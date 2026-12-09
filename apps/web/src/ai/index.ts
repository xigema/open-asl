import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action } from '@asl/engine';
import type { Ping, Session } from '../game/session';

/** The seat the computer plays, and which bot it is (a `BotSpec.id`). */
export interface ComputerSeat {
  side: string;
  bot: string;
}

export type ComputerSpeed = 'slow' | 'normal' | 'fast';

/** Where the bot service listens: same origin through nginx (`location /bot/`), or an absolute URL in dev. */
const ENDPOINT = (import.meta.env.VITE_BOT_URL ?? '/bot').replace(/\/$/, '');
/** The token the service checks (`BOT_TOKEN` on the server); empty when the service does not check one. */
const TOKEN = import.meta.env.VITE_BOT_TOKEN ?? '';

/** What `/v1/health` answers about the policy it runs. */
interface BotHealth {
  ok?: boolean;
  model?: { policy?: string; rule?: string | null; checkpoint?: string; iteration?: number | null } | null;
}

/** A bot's version label, per endpoint: what its own `/v1/health` says, so two bots never share one. */
const VERSIONS = new Map<string, string>();
const ASKING = new Set<string>();

/**
 * The label to record for a move at `endpoint`: the bot's own version once `/v1/health` has answered, and
 * `fallback` (the registry's label) until then. Recorded on every move, so a history can tell two builds apart.
 */
export function botVersion(endpoint: string, fallback: string): string {
  return VERSIONS.get(endpoint) ?? fallback;
}

/**
 * Ask a bot what it runs, once per endpoint, and remember it. A failure is ignored: the registry's label
 * stands, and the next match asks again — a version label is a record, never a reason to stall a game.
 */
export function primeBotVersion(endpoint: string, fallback: string): void {
  if (VERSIONS.has(endpoint) || ASKING.has(endpoint)) return;
  ASKING.add(endpoint);
  void (async () => {
    try {
      const response = await fetch(`${endpoint}/v1/health`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const label = labelOf((await response.json()) as BotHealth) ?? fallback;
      VERSIONS.set(endpoint, label);
    } catch {
      // Away, slow, or not there yet: the registry's label stands.
    } finally {
      ASKING.delete(endpoint);
    }
  })();
}

/** `rule:strong-control`, `checkpoint-20.pt#20`, or the policy kind: enough to tell two builds apart. */
function labelOf(health: BotHealth): string | null {
  const model = health?.model;
  if (!model) return null;
  if (typeof model.rule === 'string' && model.rule) return `rule:${model.rule}`;
  const checkpoint = typeof model.checkpoint === 'string' ? model.checkpoint.split(/[\\/]/).pop() : '';
  if (checkpoint && model.iteration !== undefined && model.iteration !== null) return `${checkpoint}#${model.iteration}`;
  if (checkpoint) return checkpoint;
  return typeof model.policy === 'string' && model.policy ? model.policy : null;
}

/** What `/v1/move` answers: the seat to move, the candidate it picked and the action that candidate stands for. */
interface BotMove {
  ok: boolean;
  seat: string;
  index: number;
  action: Action;
  thinkMs?: number;
  error?: string;
}

/** The recorded game as the bot service replays it: the scenario, the dice seed, the configuration, the actions. */
export interface BotRequest {
  scenarioId: string;
  gameSeed: string;
  setup?: 'default' | 'asop';
  los?: 'pixel' | 'grid';
  balance?: string[];
  actions: Action[];
  /** Candidate indices the client already tried and its engine refused: the service ranks the rest. */
  exclude?: number[];
}

/**
 * A `/v1/move` that did not produce a move. `transient` says the service itself is away — a deploy
 * restarting it, a dropped link — rather than the bot refusing this position, and such a failure is
 * worth waiting out instead of parking the game on an error.
 */
export class BotUnavailable extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
    /** Whether the very same request is worth sending again immediately (a restart is over in a second). */
    readonly retryNow: boolean = transient,
  ) {
    super(message);
    this.name = 'BotUnavailable';
  }
}

/** Whether a failure is the service being away (worth waiting out) rather than a real refusal. */
export const isTransientBotError = (e: unknown): boolean => e instanceof BotUnavailable && e.transient;

/** Waits between the quick re-sends of one ask: nginx answers 502 for the second or two a restart takes. */
const RETRY_WAITS_MS = [400, 1200, 3000];

/** Statuses that mean "the service is restarting or busy", not "this move is refused". */
const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What to tell the player about a status that carried no usable answer of its own. */
function statusMessage(status: number): string {
  if (status === 429) return 'the bot service is busy (HTTP 429)';
  if (status === 502 || status === 503 || status === 504) return `the bot service is restarting (HTTP ${status})`;
  return `the bot service answered ${status} without a move`;
}

/**
 * Ask the bot for one move. Throws on a transport or service error.
 *
 * A deploy restarts the bot service behind nginx, and nginx answers the request it was holding with
 * its own HTML 502 page: re-send such an answer here, so a second-long restart never reaches the
 * player. A hung service is not re-sent — the opponent hook owns that decision.
 */
export async function askBot(request: BotRequest, endpoint = ENDPOINT, token = TOKEN, timeoutMs = 45_000): Promise<BotMove> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await askOnce(request, endpoint, token, timeoutMs);
    } catch (e) {
      const wait = RETRY_WAITS_MS[attempt];
      if (!(e instanceof BotUnavailable) || !e.retryNow || wait === undefined) throw e;
      await sleep(wait);
    }
  }
}

/** One `/v1/move` call, with the one timeout the hook budgeted for it. */
async function askOnce(request: BotRequest, endpoint: string, token: string, timeoutMs: number): Promise<BotMove> {
  // A hung or overloaded service must show up as an error in a few seconds, not after the proxy's 120 s timeout.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${endpoint}/v1/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Bot-Token': token } : {}) },
      body: JSON.stringify(request),
      signal: abort.signal,
    });
  } catch (e) {
    if (abort.signal.aborted) throw new BotUnavailable(`the bot service did not answer within ${Math.round(timeoutMs / 1000)} s`, true, false);
    throw new BotUnavailable('could not reach the bot service', true);
  } finally {
    clearTimeout(timer);
  }
  const status = response.status;
  let answer: BotMove | null = null;
  try {
    answer = (await response.json()) as BotMove;
  } catch {
    answer = null; // nginx's own error page, or an empty body: the status is all there is to go on.
  }
  if (TRANSIENT_STATUS.has(status)) throw new BotUnavailable(answer?.error?.trim() || statusMessage(status), true);
  if (!response.ok || !answer) throw new BotUnavailable(answer?.error ?? statusMessage(status), false);
  if (!answer.ok) throw new BotUnavailable(answer.error ?? 'the bot service could not pick a move', false);
  return answer;
}

/** How long a service that stays down keeps being retried quietly before the player is told about it. */
const RECONNECT_BUDGET_MS = 60_000;
/** Backoff between those retries: 2 s, 4 s, then every 6 s until the budget runs out. */
const RECONNECT_BASE_MS = 2000;
const RECONNECT_MAX_MS = 6000;

/**
 * Plays the computer's side: whenever the session is waiting on `seat.side`, the recorded game (`session.actions`,
 * the recording plus every move this screen made) is sent to the bot service, which replays it with the pinned
 * referee and returns a legal action; that action is then submitted to the local game exactly as a player's would be
 * (and recorded the same way).
 *
 * A service that is briefly away (a deploy restarting it, nginx answering 502, a dropped link) is retried by
 * itself with a backoff, and shown as `retrying` rather than as a broken game. `stalled` means the bot really
 * could not move — a refusal, or a service that stayed away past the budget — reported in `error`; `retry` asks
 * again after such a failure. A slow opponent is `thinking`, not stuck.
 */
export function useComputerOpponent(
  session: Session,
  scenarioId: string,
  balance: string[],
  seat: ComputerSeat | null,
  opts: {
    budgetMs?: number;
    speed?: ComputerSpeed;
    paused?: boolean;
    onMove?: (thinkMs: number) => void;
    seed?: string;
    /** The game so far, as the bot replays it (the caller's decoded recording). */
    actions?: Action[];
    /** A campaign battle's refit data, for the bot's own replay (ignored when it has none). */
    campaign?: unknown;
    endpoint?: string;
    token?: string;
  } = {},
) {
  const { paused, speed = 'normal', onMove, seed, actions, endpoint = ENDPOINT, token = TOKEN } = opts;
  const recorded = useRef(actions ?? []);
  recorded.current = actions ?? [];
  // Read through refs: changing the speed (or a new callback identity) must not restart or block the request that is
  // already on its way, and must not be a reason for the effect to run again.
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const [watchdog, setWatchdog] = useState(0);
  const [thinking, setThinking] = useState(false);
  /** The service is away and another ask is already scheduled: not an error, just a wait. */
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const inFlight = useRef(false);
  const asked = useRef(-1);
  // The current outage: when it began, how many asks it has taken (the backoff), and the timer for the next one.
  const downSince = useRef(0);
  const failures = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The effect below must read the session as it is when the request starts, without depending on its identity
  // (every render builds a new `Session` object literal, and such a dependency would cancel requests mid-flight).
  const current = useRef(session);
  current.current = session;
  const count = session.actionCount;
  // The console diagnostic below is not a reason for the effect to run again, but it should show the latest failure.
  const errorRef = useRef(error);
  errorRef.current = error;

  /** Ask again after `delay`, unless another ask is already on its way by then. */
  const armRetry = useCallback((delay: number) => {
    if (retryTimer.current !== null) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      asked.current = -1;
      setWatchdog((n) => n + 1);
    }, delay);
  }, []);

  useEffect(() => () => {
    if (retryTimer.current !== null) clearTimeout(retryTimer.current);
  }, []);

  /** Try again now: the modal's button, and the hook's own reset after a fresh start. */
  const retry = useCallback(() => {
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    downSince.current = 0;
    failures.current = 0;
    asked.current = -1;
    setError(null);
    setRetrying(false);
    setStalled(false);
    setWatchdog((n) => n + 1);
  }, []);

  useEffect(() => {
    const s = current.current;
    const decision = s.engine.currentDecision(s.state);
    // A diagnostic line for the browser console: what the hook sees on every decision change.
    console.info('[bot]', {
      owner: decision?.owner ?? null,
      kind: decision?.kind ?? null,
      seat: seat?.side ?? null,
      count: s.actionCount,
      recorded: recorded.current.length,
      paused,
      seed: !!seed,
      inFlight: inFlight.current,
      asked: asked.current,
      error: errorRef.current,
    });
    if (!seat || paused || !seed) {
      setThinking(false);
      setRetrying(false);
      setStalled(false);
      return;
    }
    if (!decision || decision.owner !== seat.side) {
      setThinking(false);
      setRetrying(false);
      setStalled(false);
      return;
    }
    if (inFlight.current || asked.current === count) return;
    inFlight.current = true;
    asked.current = count;
    setThinking(true);
    setStalled(false);
    const began = performance.now();
    const wait = speedRef.current === 'fast' ? 0 : speedRef.current === 'slow' ? 1500 : 500;
    void (async () => {
      try {
        await sleep(wait);
        // The referee behind the service pins an older engine than this page: a candidate it offers can be refused
        // here (a rout leg, for one). Try the service's next-best candidates instead of giving up on the first.
        const tried: number[] = [];
        let lastError = 'no candidate the game accepts';
        for (let attempt = 0; attempt < 3; attempt++) {
          const answer = await askBot(
            { scenarioId, gameSeed: seed, los: 'pixel', balance, actions: recorded.current, exclude: tried },
            endpoint,
            token,
          );
          const now = current.current;
          if (now.actionCount !== count) return; // the board moved on while the bot was thinking: drop this answer
          const { side: _side, decisionId: _decisionId, ...move } = answer.action as Action & Record<string, unknown>;
          const illegal = now.check(move as never);
          if (illegal) {
            tried.push(answer.index);
            lastError = illegal;
            continue;
          }
          const refused = now.act(move as never);
          if (refused) {
            tried.push(answer.index);
            lastError = refused;
            continue;
          }
          downSince.current = 0;
          failures.current = 0;
          setError(null);
          setRetrying(false);
          onMoveRef.current?.(performance.now() - began);
          return;
        }
        throw new Error(lastError);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
        failures.current += 1;
        if (!downSince.current) downSince.current = Date.now();
        if (isTransientBotError(e) && Date.now() - downSince.current < RECONNECT_BUDGET_MS) {
          // The service is away but expected back: wait quietly and ask again — no modal, no lost game.
          setRetrying(true);
          armRetry(Math.min(RECONNECT_BASE_MS * failures.current, RECONNECT_MAX_MS));
        } else {
          setRetrying(false);
          setStalled(true);
        }
      } finally {
        inFlight.current = false;
        setThinking(false);
      }
    })();
    // Only a new decision to answer restarts this: not a re-render, and not the session object's identity.
    // The speed and the callback are read from refs, so only a new decision (or the watchdog) restarts this.
  }, [count, watchdog, seat?.side, paused, seed, endpoint, token, scenarioId, balance, armRetry]);

  // A watchdog for the one case the guards above cannot see: the bot's turn is pending, nothing is in flight, and
  // the request for this very count was already asked (a lost response, a dropped tab). Ask again after a pause.
  useEffect(() => {
    if (!seat || paused || inFlight.current || asked.current !== count) return;
    const timer = setTimeout(() => {
      asked.current = -1;
      setWatchdog((n) => n + 1);
    }, 10_000);
    return () => clearTimeout(timer);
  }, [count, watchdog, seat?.side, paused]);

  const caption = retrying ? 'is reconnecting…' : error ? `could not move: ${error}` : thinking ? 'is thinking…' : null;
  return { thinking, retrying, error, stalled, caption, retry, pings: [] as Ping[] };
}
