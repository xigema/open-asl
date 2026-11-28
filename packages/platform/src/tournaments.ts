import type { Timestamp } from './types';

/**
 * Player-run tournaments: a 4 or 8 player Single Elimination bracket, or a three-round Swiss
 * event, hosted from the lobby. Every round has its own scenario (the host picks one per round),
 * and the games themselves are ordinary online matches (`matches/{id}` carrying `tournamentId`),
 * judged and scored by the normal server.
 */
export type TournamentSize = 4 | 8;
export type TournamentFormat = 'elim' | 'swiss';
export type TournamentStatus = 'registration' | 'running' | 'complete' | 'cancelled';

/** The field sizes a tournament may have. */
export const TOURNAMENT_SIZES: readonly TournamentSize[] = [4, 8];
/** Bounds on how long a round stays open, in minutes (one evening's sitting to a whole day). */
export const TOURNAMENT_MIN_ROUND_MINUTES = 60;
export const TOURNAMENT_MAX_ROUND_MINUTES = 480;
/** Swiss events play three rounds, one scenario per round. */
export const SWISS_ROUNDS = 3;
/** The most rounds any event can have (8-player elimination needs three). */
export const TOURNAMENT_MAX_ROUNDS = 3;

/** How many rounds an elimination bracket of this size needs (4 → 2, 8 → 3). */
export const elimRounds = (size: TournamentSize): number => (size === 4 ? 2 : 3);
/** How many rounds this event plays, by format. */
export const tournamentRounds = (size: TournamentSize, format: TournamentFormat): number => (format === 'swiss' ? SWISS_ROUNDS : elimRounds(size));
/** How many tables a round of an elimination bracket has (4-player round 1 → 2 tables). */
export const elimTables = (size: TournamentSize, round: number): number => size / 2 ** round;

/**
 * The standard single-elimination seed order for `size` slots: `[1, 4, 2, 3]` for four, so that
 * adjacent entries are a first-round table (1 plays 4, 2 plays 3) and the top seeds only meet late.
 */
export function tournamentSeedOrder(size: TournamentSize): number[] {
  let order = [1];
  for (let field = 2; field <= size; field *= 2) {
    const mirror = field + 1;
    const next: number[] = [];
    for (const seed of order) next.push(seed, mirror - seed);
    order = next;
  }
  return order;
}

/** One table: a player's uid on each side, or null for a bye. */
export interface TournamentPairing {
  a: string | null;
  b: string | null;
}

/**
 * The first round's tables of an elimination bracket from the entrants' uids, best seed first.
 * An empty seat is a bye: with a full field there are none.
 */
export function firstRoundPairings(size: TournamentSize, seeds: string[]): TournamentPairing[] {
  const slots = tournamentSeedOrder(size).map((seed) => seeds[seed - 1] ?? null);
  const tables: TournamentPairing[] = [];
  for (let i = 0; i < slots.length; i += 2) tables.push({ a: slots[i] ?? null, b: slots[i + 1] ?? null });
  return tables;
}

/** Later elimination rounds: the winners of the previous round's tables, in table order, paired up. */
export function pairUp(winners: (string | null)[]): TournamentPairing[] {
  const tables: TournamentPairing[] = [];
  for (let i = 0; i < winners.length; i += 2) tables.push({ a: winners[i] ?? null, b: winners[i + 1] ?? null });
  return tables;
}

/** A player as the Swiss pairing sees them. */
export interface SwissStanding {
  uid: string;
  /** 1-based bracket seed, set when registration closes. */
  seed: number;
  points: number;
  wins: number;
  losses: number;
  draws: number;
  /** Everyone this player has faced (byes are not opponents). */
  opponents: string[];
  /** Already had a bye in an earlier round. */
  byed: boolean;
  /** Buchholz: the sum of this player's opponents' points. */
  buchholz: number;
}

/** A Swiss entry document, as far as the standings need it. */
export interface SwissEntry {
  uid: string;
  seed?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  /** Newer entries store their points; older ones are worked out from the record. */
  points?: number;
}

/** 1 / 0.5 / 0 for a Swiss record. */
const entryPoints = (entry: SwissEntry): number => entry.points ?? (entry.wins ?? 0) + (entry.draws ?? 0) / 2;

/**
 * The first round of a Swiss event: the field in seed order, the top half drawn against the bottom
 * half (1 v 5, 2 v 6, ... in an eight-player field). An odd field gives the last seed the bye.
 */
export function firstSwissPairings(seeds: string[]): TournamentPairing[] {
  const list = [...seeds];
  const tables: TournamentPairing[] = [];
  const bye = list.length % 2 === 1 ? list.pop() ?? null : null;
  const half = list.length / 2;
  for (let i = 0; i < half; i++) tables.push({ a: list[i]!, b: list[i + half]! });
  if (bye) tables.push({ a: bye, b: null });
  return tables;
}

/** Standings order: points, then Buchholz, then wins, then the original seed, then uid. */
export function compareStanding(a: SwissStanding, b: SwissStanding): number {
  return b.points - a.points || b.buchholz - a.buchholz || b.wins - a.wins || a.seed - b.seed || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
}

/**
 * The current standings from the entry documents and the rounds played so far: points, opponents,
 * byes and the Buchholz tiebreak (the points of everyone the player has faced).
 */
export function swissStandings(entries: SwissEntry[], rounds: { tables: TournamentTableDoc[] }[]): SwissStanding[] {
  const points = new Map(entries.map((entry) => [entry.uid, entryPoints(entry)] as const));
  const opponents = new Map<string, string[]>(entries.map((entry) => [entry.uid, []] as const));
  const byed = new Set<string>();
  for (const round of rounds) {
    for (const table of round.tables) {
      if (table.a && table.b) {
        opponents.get(table.a)?.push(table.b);
        opponents.get(table.b)?.push(table.a);
      } else if (table.a || table.b) {
        byed.add((table.a ?? table.b)!);
      }
    }
  }
  const buchholz = new Map<string, number>();
  for (const entry of entries) {
    const sum = (opponents.get(entry.uid) ?? []).reduce((total, uid) => total + (points.get(uid) ?? 0), 0);
    buchholz.set(entry.uid, sum);
  }
  return entries.map((entry) => {
    const wins = entry.wins ?? 0;
    const losses = entry.losses ?? 0;
    const draws = entry.draws ?? 0;
    return {
      uid: entry.uid,
      seed: entry.seed ?? Number.MAX_SAFE_INTEGER,
      points: entryPoints(entry),
      wins,
      losses,
      draws,
      opponents: opponents.get(entry.uid) ?? [],
      byed: byed.has(entry.uid),
      buchholz: buchholz.get(entry.uid) ?? 0,
    };
  });
}

/**
 * The next round's tables from the standings: players meet in score order, never the same opponent
 * twice (unless the field leaves no alternative), and an odd field gives the lowest-ranked player
 * who has not yet had a bye the bye.
 */
export function nextSwissPairings(standings: SwissStanding[]): TournamentPairing[] {
  const pool = [...standings].sort(compareStanding);
  const tables: TournamentPairing[] = [];
  if (pool.length % 2 === 1) {
    let index = -1;
    for (let i = pool.length - 1; i >= 0; i--) {
      if (!pool[i]!.byed) {
        index = i;
        break;
      }
    }
    if (index < 0) index = pool.length - 1;
    const bye = pool.splice(index, 1)[0]!;
    tables.push({ a: bye.uid, b: null });
  }
  const used = new Set<number>();
  const played = (a: SwissStanding, b: SwissStanding) => a.opponents.includes(b.uid);
  for (let i = 0; i < pool.length; i++) {
    if (used.has(i)) continue;
    const me = pool[i]!;
    let opponent = -1;
    // First choice: the nearest player in the standings this one has not played yet.
    for (let k = i + 1; k < pool.length; k++) {
      if (!used.has(k) && !played(me, pool[k]!)) {
        opponent = k;
        break;
      }
    }
    // No unplayed opponent left: a rematch, rather than a player left unpaired.
    if (opponent < 0) {
      for (let k = i + 1; k < pool.length; k++) {
        if (!used.has(k)) {
          opponent = k;
          break;
        }
      }
    }
    if (opponent < 0) continue;
    used.add(i);
    used.add(opponent);
    tables.push({ a: me.uid, b: pool[opponent]!.uid });
  }
  return tables;
}

/** tournaments/{id}: the event, its per-round scenarios and its clock. */
export interface TournamentScenario {
  scenarioId: string;
  balance: string[];
}

export interface TournamentDoc {
  name: string;
  rulesetId: string;
  format: TournamentFormat;
  size: TournamentSize;
  status: TournamentStatus;
  /** The member who runs the event. */
  hostUid: string;
  hostNickname: string;
  /** One scenario per round, round 1 first; its length is the event's round count. */
  scenarios: TournamentScenario[];
  /** How many rounds the event plays (2 or 3 for elimination, 3 for Swiss). */
  rounds: number;
  /** How long a round stays open, in minutes; the host may change it between rounds. */
  roundMinutes: number;
  /** 0 before the first round; 1-based once started. */
  currentRound: number;
  /** Entrants so far (the `entries` subcollection is authoritative; this mirrors its size). */
  entryCount: number;
  winnerUid: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt: Timestamp | null;
  /** One-scenario single-elimination events created before the per-round scenarios: migrated on deploy. */
  scenarioId?: string;
  balance?: string[];
}

/** tournaments/{id}/entries/{uid}: one entrant. */
export interface TournamentEntryDoc {
  uid: string;
  nickname: string;
  /** 1-based seed, assigned when registration closes (by Elo, strongest first). */
  seed: number;
  wins: number;
  losses: number;
  draws: number;
  /** Swiss points: a win 1, a draw half. Worked out from the record when absent. */
  points?: number;
  /** Left before the start, or forfeited after it: never paired again. */
  withdrawn: boolean;
  joinedAt: Timestamp;
}

/** How a table was settled: a side won, it was a draw, or one side forfeited. */
export type TournamentTableResult = 'a' | 'b' | 'draw' | 'forfeit';

/** tournaments/{id}/rounds/{n}: one round, its scenario and its tables. */
export interface TournamentRoundDoc {
  n: number;
  status: 'pending' | 'running' | 'complete';
  opensAt: Timestamp;
  /** When the round closes; null while the round waits to be opened. */
  closesAt: Timestamp | null;
  /** The round's scenario (new documents); older ones fall back to the tournament's own. */
  scenarioId?: string;
  balance?: string[];
  tables: TournamentTableDoc[];
}

/** One table of a round: the two players, their match and how it ended. */
export interface TournamentTableDoc {
  table: number;
  a: string | null;
  b: string | null;
  matchId: string | null;
  result: TournamentTableResult | null;
  winnerUid: string | null;
  loserUid: string | null;
  openedAt: Timestamp | null;
  finishedAt: Timestamp | null;
}

/** Whether a table has its outcome (a bye counts as decided). */
export const isTableDecided = (table: TournamentTableDoc): boolean => table.result !== null || (!!table.a && !table.b) || (!!table.b && !table.a);
/** Whether every table of the round is decided. */
export const isRoundComplete = (round: TournamentRoundDoc): boolean => round.tables.every(isTableDecided);
