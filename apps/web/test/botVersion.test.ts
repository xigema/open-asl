import { afterEach, describe, expect, it, vi } from 'vitest';
import { botVersion, primeBotVersion } from '../src/ai';

/** A `/v1/health` answer with this model block, as the bot service sends it. */
const health = (model: unknown) => ({ ok: true, json: async () => ({ ok: true, model }) }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the bot version label', () => {
  it('reads a rule bot and a checkpoint bot once per endpoint, and keeps the fallback until it answers', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      asked.push(url);
      return url.startsWith('/bot/wb') ? health({ policy: 'rule', rule: 'workbuddy' }) : health({ policy: 'model', checkpoint: '/models/checkpoint-20.pt', iteration: 20 });
    }));

    expect(botVersion('/bot', 'r15-20')).toBe('r15-20');
    primeBotVersion('/bot', 'r15-20');
    primeBotVersion('/bot', 'r15-20'); // already on its way: one ask
    await vi.waitFor(() => expect(botVersion('/bot', 'r15-20')).toBe('checkpoint-20.pt#20'));
    expect(asked.filter((u) => u === '/bot/v1/health')).toHaveLength(1);

    primeBotVersion('/bot/wb', 'workbuddy');
    await vi.waitFor(() => expect(botVersion('/bot/wb', 'workbuddy')).toBe('rule:workbuddy'));
    // Two bots, two labels: a move recorded on either says which build played it.
    expect(botVersion('/bot', 'r15-20')).not.toBe(botVersion('/bot/wb', 'workbuddy'));
  });

  it('falls back to the registry label when the service is away, and asks again next time', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls += 1;
      throw new Error('connection refused');
    }));
    primeBotVersion('/bot/away', 'registry-label');
    await vi.waitFor(() => expect(calls).toBe(1));
    expect(botVersion('/bot/away', 'registry-label')).toBe('registry-label');
    primeBotVersion('/bot/away', 'registry-label');
    await vi.waitFor(() => expect(calls).toBe(2));
  });

  it('names a checkpoint without an iteration by its file, and anything else by its policy', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.startsWith('/bot/one') ? health({ policy: 'model', checkpoint: 'runs\\r16\\checkpoint-24.pt' }) : health({ policy: 'ensemble' }))));
    primeBotVersion('/bot/one', 'x');
    primeBotVersion('/bot/two', 'x');
    await vi.waitFor(() => expect(botVersion('/bot/one', 'x')).toBe('checkpoint-24.pt'));
    await vi.waitFor(() => expect(botVersion('/bot/two', 'x')).toBe('ensemble'));
  });
});
