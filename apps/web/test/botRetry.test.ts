// A deploy restarts the bot service, and nginx answers the move it was holding with its own HTML 502
// page. That used to surface as "bot service answered 502 with no JSON" and park the player on the
// "could not move" modal. The ask must ride out a restart by itself and keep the message readable.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askBot, BotUnavailable, isTransientBotError, type BotRequest } from '../src/ai';

const request: BotRequest = { scenarioId: 'sk-s1', gameSeed: 'seed-1', los: 'pixel', actions: [] };
const move = { ok: true, seat: 'ge', index: 0, action: { type: 'endPhase', side: 'ge' } };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
/** What nginx sends while the bot service is down: an HTML error page, not JSON. */
const html = (status: number) => new Response('<html><body>502 Bad Gateway</body></html>', { status, headers: { 'Content-Type': 'text/html' } });

/** Run an ask under fake timers and settle it after `ms`, without leaving an unhandled rejection. */
async function settle<T>(ask: Promise<T>, ms: number) {
  const outcome = ask.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.advanceTimersByTimeAsync(ms);
  return outcome;
}

describe('asking the bot for a move', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('re-sends a 502 from a restart and returns the move once the service is back', async () => {
    fetchMock.mockResolvedValueOnce(html(502)).mockResolvedValueOnce(json(200, move));

    const outcome = await settle(askBot(request, 'http://bot.test', 'token'), 2000);

    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.value).toEqual(move);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports a service that stays down as restarting, not as a JSON problem', async () => {
    fetchMock.mockImplementation(async () => html(502));

    const outcome = await settle(askBot(request, 'http://bot.test', 'token'), 10_000);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toBeInstanceOf(BotUnavailable);
      const e = outcome.error as BotUnavailable;
      expect(e.message).toContain('restarting');
      expect(e.message).not.toContain('JSON');
      expect(isTransientBotError(e)).toBe(true);
    }
    // Three quick re-sends (0.4 s + 1.2 s + 3 s), then the failure is reported.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('does not re-send a refusal the service meant: a bad token is reported at once', async () => {
    fetchMock.mockResolvedValue(json(401, { ok: false, error: 'bad token' }));

    const outcome = await settle(askBot(request, 'http://bot.test', 'token'), 10_000);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect((outcome.error as Error).message).toBe('bad token');
      expect(isTransientBotError(outcome.error)).toBe(false);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces the service’s own refusal without re-sending it', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: false, error: 'no candidate the game accepts' }));

    const outcome = await settle(askBot(request, 'http://bot.test', 'token'), 10_000);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect((outcome.error as Error).message).toBe('no candidate the game accepts');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('waits out a hung service once and reports the timeout, leaving the retry to the opponent hook', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );

    const outcome = await settle(askBot(request, 'http://bot.test', 'token', 5000), 6000);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      const e = outcome.error as BotUnavailable;
      expect(e.message).toBe('the bot service did not answer within 5 s');
      expect(isTransientBotError(e)).toBe(true);
    }
    // A timeout already cost the full budget: it is not re-sent from inside the ask.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
