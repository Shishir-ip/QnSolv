import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { getAiProvider, normalizeAiDraft, normalizeBaseUrl, parseModelJson, providerJson } from '../../_lib/ai.js';
import { aiChatBody as schema, aiDraftItemSchema } from '../../../shared/validation.js';
import type { z } from 'zod';
import type { AiChatResponse, AiDraft } from '../../../shared/api-contract.js';

type ChatOptions = z.infer<typeof schema>['options'];

const JSON_RULES = `When the teacher asks for questions, respond with ONLY one JSON object and nothing else — no markdown fences, no prose:
{"reply":"optional one-sentence summary","questions":[ ...items... ]}
Each item has "type", "prompt" (the question text), "marks" (number), "explanation" (short, optional) plus type-specific fields:
- "mcq": "options" (2-8 strings), "correctIndex" (0-based index of the single correct option)
- "multi": "options" (2-8 strings), "correctIndexes" (0-based array of all correct options)
- "boolean": "correct" (true or false)
- "short": "accepted" (array of accepted short answers), "modelAnswer" (ideal answer)
- "long": "modelAnswer" (a full model answer)
- "numeric": "value" (number), "tolerance" (number, optional), "unit" (string, optional)
- "fill": write each blank as ___ (three underscores) inside "prompt"; "blanks" is an array with one entry per blank, each an array of accepted answers for that blank.
Every item must be complete and gradeable. Do not invent facts outside the provided material when material is attached.`;

function buildSystemPrompt(options: ChatOptions, wantQuestions: boolean): string {
  const parts = ['You are an expert exam question writer helping a teacher on QnSolv, a school exam platform.'];
  if (options?.difficulty) parts.push(`Target difficulty: ${options.difficulty}.`);
  if (options?.marks !== undefined && options.marks > 0) parts.push(`Each question is worth ${options.marks} marks unless the teacher says otherwise.`);
  if (options?.count) parts.push(`Generate about ${options.count} questions in total unless the teacher asks for a different number.`);
  if (options?.types?.length) parts.push(`Use only these question types: ${options.types.join(', ')}.`);
  if (options?.language) parts.push(`Write all questions and answers in ${options.language}.`);
  if (options?.instructions) parts.push(`Extra instructions from the teacher: ${options.instructions}`);
  parts.push(wantQuestions ? JSON_RULES : 'Answer the teacher conversationally in plain text. Do not output JSON.');
  return parts.join('\n');
}

/**
 * POST /api/ai/chat — proxies the conversation to the teacher's provider.
 * With wantQuestions the model is instructed to emit strict JSON which is normalized
 * into real Question + AnswerKey pairs; invalid items are dropped and counted.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const input = await parseBody(req, schema);
  const provider = await getAiProvider(user.uid, input.providerId);

  const messages: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: buildSystemPrompt(input.options, input.wantQuestions) },
    ...input.messages.map((m) =>
      m.images?.length
        ? {
            role: m.role,
            content: [
              { type: 'text', text: m.content },
              ...m.images.map((url) => ({ type: 'image_url', image_url: { url } })),
            ],
          }
        : { role: m.role, content: m.content },
    ),
  ];

  const data = await providerJson(`${normalizeBaseUrl(provider.baseUrl)}/chat/completions`, provider.apiKey, 90_000, {
    method: 'POST',
    body: JSON.stringify({ model: provider.model, messages, temperature: 0.7, max_tokens: 4000 }),
  });

  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  const content = typeof first?.message?.content === 'string' ? first.message.content.trim() : '';
  if (!content) throw new ApiError(502, 'ai_empty', 'The AI provider returned an empty response. Try again or switch the model.');

  if (!input.wantQuestions) {
    const body: AiChatResponse = { reply: content, questions: [], dropped: 0 };
    res.status(200).json(body);
    return;
  }

  const parsed = parseModelJson(content);
  if (!parsed || !Array.isArray(parsed.questions)) {
    // The model answered in prose despite instructions — show it rather than failing.
    const body: AiChatResponse = { reply: content, questions: [], dropped: 0 };
    res.status(200).json(body);
    return;
  }

  const questions: AiDraft[] = [];
  let dropped = 0;
  for (const raw of (parsed.questions as unknown[]).slice(0, 60)) {
    const item = aiDraftItemSchema.safeParse(raw);
    const draft = item.success ? normalizeAiDraft(item.data, questions.length) : null;
    if (draft) questions.push(draft);
    else dropped += 1;
  }

  const summary = `Generated ${questions.length} question${questions.length === 1 ? '' : 's'}${dropped > 0 ? ` (${dropped} invalid item${dropped === 1 ? '' : 's'} dropped)` : ''}. Review and edit the drafts below, then create an exam.`;
  const reply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : summary;
  const body: AiChatResponse = { reply, questions, dropped };
  res.status(200).json(body);
});