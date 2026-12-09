// The player's half of the 502: a restart of the bot service must read as "reconnecting", not park the
// game on the "could not move" modal with a Reload button. A refusal the bot really meant still stops.
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useComputerOpponent } from '../src/ai';
import type { Session } from '../src/game/session';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A board whose only decision belongs to the computer's seat: every render asks the bot for it. */
const session = {
  engine: { currentDecision: () => ({ owner: 'ge', kind: 'move', decisionId: 'd0' }) },
  state: {},
  log: [],
  act: () => null,
  check: () => null,
  undo: () => {},
  canUndo: false,
  actionCount: 0,
  actions: [],
  replayError: null,
} as unknown as Session;

const move = { ok: true, seat: 'ge', index: 0, action: { type: 'endPhase', side: 'ge' } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const html = (status: number) => new Response('<html><body>502 Bad Gateway</body></html>', { status, headers: { 'Content-Type': 'text/html' } });

let seen: Array<ReturnType<typeof useComputerOpponent>> = [];

function Probe() {
  seen.push(useComputerOpponent(session, 'sk-s1', [], { side: 'ge', bot: 'x' }, { seed: 'seed-1', endpoint: '/bot', token: 'token', speed: 'fast' }));
  return null;
}

describe('the computer opponent when the service restarts', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(async () => {
    vi.useFakeTimers();
    seen = [];
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Advance the timers inside `act`, so the state the hook publishes lands in `seen`. */
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it('waits out a restart and plays on instead of stalling', async () => {
    const fetchMock = vi.fn();
    // One restart: nginx answers 502 for as long as the service takes to come back, then the move.
    fetchMock.mockResolvedValueOnce(html(502)).mockResolvedValueOnce(html(502)).mockResolvedValueOnce(json(200, move));
    vi.stubGlobal('fetch', fetchMock);

    await advance(5000); // 0.4 s + 1.2 s of re-sends, then the answer
    const waiting = seen.at(-1)!;
    expect(waiting.stalled).toBe(false);
    expect(waiting.retrying).toBe(false); // the restart never even reached the reconnect state
    expect(waiting.error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows a reconnecting opponent while the service stays down, and keeps asking', async () => {
    const fetchMock = vi.fn(async () => html(502));
    vi.stubGlobal('fetch', fetchMock);

    await advance(5000); // the four quick asks of one call all fail
    const waiting = seen.at(-1)!;
    expect(waiting.stalled).toBe(false); // no modal: the game is waiting, not broken
    expect(waiting.retrying).toBe(true);
    expect(waiting.error).toContain('restarting');
    expect(waiting.caption).toBe('is reconnecting…');

    // The backoff asks again by itself: the service is back, and the move goes in.
    fetchMock.mockResolvedValueOnce(json(200, move));
    await advance(4000); // the reconnect timer fires and the hook starts the next ask
    await advance(1000); // that ask's own playback pause, then the fetch
    const playing = seen.at(-1)!;
    expect(playing.retrying).toBe(false);
    expect(playing.error).toBeNull();
  });

  it('still stalls on a refusal the bot meant, and lets the player ask again', async () => {
    const fetchMock = vi.fn(async () => json(401, { ok: false, error: 'bad token' }));
    vi.stubGlobal('fetch', fetchMock);

    await advance(1000);
    const failed = seen.at(-1)!;
    expect(failed.stalled).toBe(true);
    expect(failed.retrying).toBe(false);
    expect(failed.error).toBe('bad token');

    // The "Try again" button: a fixed token now, and the game goes on.
    fetchMock.mockResolvedValue(json(200, move));
    await act(async () => failed.retry());
    await advance(1000);
    const playing = seen.at(-1)!;
    expect(playing.stalled).toBe(false);
    expect(playing.error).toBeNull();
  });
});
