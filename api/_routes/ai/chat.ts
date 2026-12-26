import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { getAiProvider, normalizeAiDraft, normalizeBaseUrl, parseModelJson, providerJson, salvageModelJson } from '../../_lib/ai.js';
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
Every item must be complete and gradeable. Do not invent facts outside the provided material when material is attached.
Keep "explanation" to 1-2 short sentences and "reply" to one short sentence so the JSON always fits in the response budget. Never leave the JSON unfinished.`;

type ExistingQuestion = { type: string; prompt: string; marks?: number };

function buildSystemPrompt(options: ChatOptions, wantQuestions: boolean, existing: ExistingQuestion[]): string {
  const parts = ['You are an expert exam question writer helping a teacher on QnSolv, a school exam platform.'];
  parts.push(
    'The settings below are DEFAULTS for a brand-new set only. The teacher\'s latest message always overrides them: ' +
      'if it names a number of questions, question types, marks, difficulty or language, follow the message exactly, not the defaults.',
  );
  if (options?.difficulty) parts.push(`Default difficulty: ${options.difficulty}.`);
  if (options?.marks !== undefined && options.marks > 0) parts.push(`Default marks per question: ${options.marks}.`);
  if (options?.count) parts.push(`Default size of a NEW question set: about ${options.count}. This is NOT a quota for every reply.`);
  if (options?.types?.length && options.types.length < 7) parts.push(`Allowed question types (unless the teacher asks for others): ${options.types.join(', ')}.`);
  if (options?.language) parts.push(`Write all questions and answers in ${options.language}.`);
  if (options?.instructions) parts.push(`Extra instructions from the teacher: ${options.instructions}`);
  if (wantQuestions && existing.length > 0) {
    const lines = existing.map((q, i) => `${i + 1}. [${q.type}${q.marks !== undefined ? `, ${q.marks} mark${q.marks === 1 ? '' : 's'}` : ''}] ${q.prompt}`);
    parts.push(
      `The teacher ALREADY has these ${existing.length} draft question(s) from this conversation:\n${lines.join('\n')}\n` +
        'Follow-up rules (very important):\n' +
        '- If the teacher asks to ADD more questions (e.g. "add 2 short questions"), output ONLY the new questions requested — exactly that number and type. NEVER re-output or regenerate the existing drafts.\n' +
        '- New questions must not duplicate or closely paraphrase any existing draft above.\n' +
        '- If the teacher asks to REPLACE, redo or change the existing questions, output the full replacement set.\n' +
        '- Keep using the same attached material and subject context from earlier messages.',
    );
  }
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

  const existing = input.existingQuestions ?? [];
  const messages: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: buildSystemPrompt(input.options, input.wantQuestions, existing) },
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
    body: JSON.stringify({ model: provider.model, messages, temperature: 0.7, max_tokens: 8000 }),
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

  let parsed = parseModelJson(content);
  let truncated = false;
  if (!parsed || !Array.isArray(parsed.questions)) {
    // The JSON was likely cut off by the token limit — recover every complete item.
    const salvaged = salvageModelJson(content);
    if (salvaged) {
      parsed = { reply: salvaged.reply, questions: salvaged.questions };
      truncated = true;
    }
  }
  if (!parsed || !Array.isArray(parsed.questions)) {
    // Prose answer — show it. But never dump raw/broken JSON into the chat bubble.
    const looksLikeJson = content.trimStart().startsWith('{') || /"questions"\s*:/.test(content);
    const reply = looksLikeJson
      ? 'The model returned an incomplete response that could not be read. Please try again, or ask for fewer questions at a time (e.g. "add 5 MCQs").'
      : content;
    const body: AiChatResponse = { reply, questions: [], dropped: 0 };
    res.status(200).json(body);
    return;
  }

  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const existingPrompts = new Set(existing.map((q) => norm(q.prompt)));
  const questions: AiDraft[] = [];
  let dropped = 0;
  let duplicates = 0;
  for (const raw of (parsed.questions as unknown[]).slice(0, 60)) {
    const item = aiDraftItemSchema.safeParse(raw);
    if (item.success && existingPrompts.has(norm(item.data.prompt))) {
      duplicates += 1;
      continue;
    }
    const draft = item.success ? normalizeAiDraft(item.data, questions.length) : null;
    if (draft) {
      questions.push(draft);
      existingPrompts.add(norm(draft.question.statement));
    } else dropped += 1;
  }

  const notes = [
    dropped > 0 ? `${dropped} invalid item${dropped === 1 ? '' : 's'} dropped` : '',
    duplicates > 0 ? `${duplicates} duplicate${duplicates === 1 ? '' : 's'} of existing drafts skipped` : '',
    truncated ? 'the response was cut off, so only complete questions were recovered — ask me to continue for the rest' : '',
  ].filter(Boolean);
  const summary = `Generated ${questions.length} question${questions.length === 1 ? '' : 's'}${notes.length ? ` (${notes.join('; ')})` : ''}. Review and edit the drafts below, then create an exam.`;
  const modelReply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : '';
  const reply = modelReply ? `${modelReply}${notes.length ? ` Note: ${notes.join('; ')}.` : ''}` : summary;
  const body: AiChatResponse = { reply, questions, dropped };
  res.status(200).json(body);
});