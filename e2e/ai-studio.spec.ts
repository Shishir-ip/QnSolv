import { test, expect } from './fixtures';
import { signUp } from './helpers';

/**
 * AI Question Studio: provider management (real API + emulator), chat → draft cards →
 * exam creation (deterministic /api/ai/chat stub), and Fetch models (stubbed /api/ai/models).
 * Stubbed responses match the real shared schema so the console guard stays clean.
 */

const STAMP = Date.now();

/** A provider row exactly as GET /api/ai/providers returns it (masked key). */
const stubProvider = {
  id: 'stubprovider1',
  name: 'Stub provider',
  baseUrl: 'https://api.stub.local/v1',
  model: 'stub-model',
  keyLast4: '1234',
  createdAt: STAMP,
  updatedAt: STAMP,
};

const core = {
  images: [],
  negativeMarks: null,
  required: true,
  parentId: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const mcq = (id: string, statement: string, order: number, options: string[], correctId: string) => ({
  question: {
    ...core,
    id,
    type: 'mcq',
    statement,
    marks: 1,
    order,
    options: options.map((text, i) => ({ id: `${id}o${i}`, text, image: null })),
    display: 'list',
    columns: 1,
  },
  key: { kind: 'choice', optionIds: [correctId], explanation: 'Straight from the chapter.' },
});

const shortDraft = {
  question: {
    ...core,
    id: 'qshort00001',
    type: 'short',
    statement: 'Define osmosis in one sentence.',
    marks: 2,
    order: 2,
    maxChars: 200,
    lines: 1,
    allowImages: true,
    maxImages: 4,
  },
  key: {
    kind: 'text',
    accepted: ['osmosis'],
    caseSensitive: false,
    modelAnswer: 'Osmosis is the movement of water across a semipermeable membrane.',
    explanation: '',
  },
};

const chatResponse = {
  reply: 'Here are 2 MCQs and 1 short question with marks.',
  questions: [
    mcq('qmcq000001', 'What is 2 + 2?', 0, ['3', '4', '5', '6'], 'qmcq000001o1'),
    mcq('qmcq000002', 'What is 5 + 5?', 1, ['8', '9', '10', '11'], 'qmcq000002o2'),
    shortDraft,
  ],
  dropped: 0,
};

async function stubProviders(page: import('@playwright/test').Page): Promise<void> {
  await page.route('**/api/ai/providers', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ providers: [stubProvider] }) }),
  );
}

test('ai studio: add, edit and delete a custom provider', async ({ page }) => {
  test.setTimeout(150_000);
  await signUp(page, 'teacher', 'AI Teacher');
  await page.goto('/teacher/ai-studio');
  await expect(page.getByRole('heading', { name: 'AI Question Studio' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('No AI provider yet')).toBeVisible();

  // Empty state → manager modal with presets and setup steps.
  await page.getByRole('button', { name: 'Add your first AI provider' }).click();
  const dialog = page.getByRole('dialog', { name: 'AI providers' });
  await expect(dialog.getByLabel('Preset')).toHaveValue('gemini');
  await expect(dialog.getByText(/aistudio\.google\.com\/apikey/)).toBeVisible();
  await dialog.getByLabel('Preset').selectOption('custom');
  await expect(dialog.getByText(/any OpenAI-compatible API/)).toBeVisible();

  const addForm = page.getByTestId('provider-add-form');
  await addForm.getByLabel('Name', { exact: true }).fill('Custom test provider');
  await addForm.getByLabel('Base URL').fill('https://api.example.com/v1');
  await addForm.getByLabel('API key').fill('sk-test-1234567890abcd');
  await addForm.getByLabel('Model', { exact: true }).fill('test-model');
  await page.getByRole('button', { name: 'Add provider', exact: true }).click();

  // Row appears with the masked key; the full key is never rendered.
  await expect(dialog.getByText('Custom test provider')).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText(/key •••• abcd/)).toBeVisible();
  await expect(dialog.getByText('sk-test-1234567890abcd')).toHaveCount(0);

  // Switcher outside the modal lists the new provider.
  await dialog.getByRole('button', { name: 'Close' }).click();
  const switcher = page.getByLabel('AI provider', { exact: true });
  await expect(switcher).toBeVisible();
  await expect(switcher.locator('option')).toContainText('Custom test provider');

  // Edit: rename and change the model.
  await page.getByRole('button', { name: 'Manage providers' }).click();
  await dialog.getByRole('button', { name: 'Edit' }).click();
  const editForm = page.getByTestId('provider-edit-form');
  await editForm.getByLabel('Name', { exact: true }).fill('Renamed provider');
  await editForm.getByLabel('Model', { exact: true }).fill('renamed-model');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('Renamed provider')).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText('renamed-model')).toBeVisible();

  // Delete with confirmation → back to the empty state.
  await page.getByRole('button', { name: 'Remove Renamed provider' }).click();
  await page.getByRole('button', { name: 'Remove provider' }).click();
  await expect(dialog.getByText('No providers yet. Add one below.')).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('No AI provider yet')).toBeVisible();
});

test('ai studio: chat drafts become a new exam in the builder', async ({ page }) => {
  test.setTimeout(150_000);
  await stubProviders(page);
  await page.route('**/api/ai/chat', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(chatResponse) }),
  );

  await signUp(page, 'teacher', 'Draft Teacher');
  await page.goto('/teacher/ai-studio');
  await expect(page.getByRole('heading', { name: 'AI Question Studio' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('AI provider', { exact: true })).toBeVisible();

  // Template chips are offered on an empty thread.
  await expect(page.getByRole('button', { name: /10 MCQs from the attached chapter/ })).toBeVisible();

  await page.getByLabel('Prompt').fill('Make 2 MCQs and 1 short question with marks');
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  // Reply bubble + three editable draft cards.
  await expect(page.getByText('Here are 2 MCQs and 1 short question with marks.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel('Question text')).toHaveCount(3);
  await expect(page.getByLabel('Question text').first()).toHaveValue('What is 2 + 2?');
  await expect(page.getByLabel('Option 2', { exact: true }).first()).toHaveValue('4');

  // Edit the first draft's marks, then create the exam.
  await page.getByLabel('Marks').first().fill('5');
  await page.getByRole('button', { name: 'Create exam from 3 drafts' }).click();

  await page.waitForURL(/\/teacher\/exams\/[a-z0-9]+\/edit/, { timeout: 30_000 });
  await expect(page.getByText('What is 2 + 2?').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('What is 5 + 5?').first()).toBeVisible();
  await expect(page.getByText('Define osmosis in one sentence.').first()).toBeVisible();
});

test('ai studio: fetch models populates a selectable list', async ({ page }) => {
  test.setTimeout(150_000);
  await stubProviders(page);
  await page.route('**/api/ai/models', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: ['model-a', 'model-b', 'model-c'] }) }),
  );

  await signUp(page, 'teacher', 'Models Teacher');
  await page.goto('/teacher/ai-studio');
  await expect(page.getByRole('heading', { name: 'AI Question Studio' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Manage providers' }).click();

  const dialog = page.getByRole('dialog', { name: 'AI providers' });
  await dialog.getByRole('button', { name: 'Edit' }).click();
  const editForm = page.getByTestId('provider-edit-form');
  await editForm.getByLabel('Model', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Fetch models' }).click();

  const picker = editForm.getByLabel('Available models');
  await expect(picker).toBeVisible({ timeout: 20_000 });
  await expect(picker.locator('option')).toHaveCount(4); // placeholder + 3 ids
  await picker.selectOption('model-b');
  await expect(editForm.getByLabel('Model', { exact: true })).toHaveValue('model-b');
});