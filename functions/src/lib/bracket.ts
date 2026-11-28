/**
 * Pure tournament arithmetic for the player-run events: the Elo seeding, the scenario each round is
 * played on, the table documents of a round (byes are settled as the round is laid out) and the
 * pairings the next round takes. Nothing here reads or writes Firestore, so
 * `functions/test/bracket.test.ts` can exercise it directly; the Cloud Functions that use it live in
 * `functions/src/tournaments.ts`.
 */
import {
  SWISS_ROUNDS,
  TOURNAMENT_MAX_ROUND_MINUTES,
  TOURNAMENT_MIN_ROUND_MINUTES,
  firstRoundPairings,
  firstSwissPairings,
  nextSwissPairings,
  pairUp,
  type SwissStanding,
  type Timestamp,
  type TournamentDoc,
  type TournamentEntryDoc,
  type TournamentPairing,
  type TournamentRoundDoc,
  type TournamentSize,
  type TournamentTableDoc,
} from '@asl/platform';

/** How long a round lasts unless the host asks otherwise, in minutes (four hours). */
export const DEFAULT_ROUND_MINUTES = 240;

/**
 * A round length in minutes: a number clamped into the supported 1-8 hour span, or the default for
 * a missing or non-numeric value. The lobby only offers lengths inside the span; clamping keeps a
 * stale client from either failing outright or silently shortening a round to nothing.
 */
export function clampRoundMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_ROUND_MINUTES;
  return Math.min(TOURNAMENT_MAX_ROUND_MINUTES, Math.max(TOURNAMENT_MIN_ROUND_MINUTES, Math.round(value)));
}

/**
 * Entrant uids best seed first: by Elo, strongest first, and by uid where two are level so the field
 * never depends on the order the entry documents happen to be read in.
 */
export function seedOrder(entrants: ReadonlyArray<{ uid: string; elo: number }>): string[] {
  return [...entrants]
    .sort((a, b) => b.elo - a.elo || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0))
    .map((entrant) => entrant.uid);
}

/**
 * Swiss points an entry holds: the stored total, or (for entries written before points were kept)
 * the one its record works out to: a win is a point, a draw half.
 */
export function pointsOf(entry: Pick<TournamentEntryDoc, 'points' | 'wins' | 'draws'>): number {
  return entry.points ?? (entry.wins ?? 0) + (entry.draws ?? 0) / 2;
}

/**
 * How many rounds an event plays: the count stored when it was created, or for tournaments created
 * before per-format play the format's own (Swiss three, elimination one per halving of the field).
 */
export function roundsOf(tournament: Pick<TournamentDoc, 'format' | 'size' | 'rounds'>): number {
  if (typeof tournament.rounds === 'number' && tournament.rounds >= 1) return tournament.rounds;
  if (tournament.format === 'swiss') return SWISS_ROUNDS;
  // Elimination halves the field every round: four players two rounds, eight three (a legacy
  // sixteen-player event four).
  return Math.max(1, Math.round(Math.log2(tournament.size)));
}

/**
 * The scenario and balance a round is played on: the round's own (documents written since the host
 * picks one per round), else the event's per-round list, else the single scenario an event created
 * before that carries. `scenarioId` is null only for a malformed document.
 */
export function roundScenarioOf(
  tournament: Pick<TournamentDoc, 'scenarios' | 'scenarioId' | 'balance'>,
  n: number,
  round?: Pick<TournamentRoundDoc, 'scenarioId' | 'balance'>,
): { scenarioId: string | null; balance: string[] } {
  const perRound = tournament.scenarios?.[n - 1];
  return {
    scenarioId: round?.scenarioId ?? perRound?.scenarioId ?? tournament.scenarioId ?? null,
    balance: round?.balance ?? perRound?.balance ?? tournament.balance ?? [],
  };
}

/** One table's document from the pairing that holds it; a bye is decided from the start. */
function table(n: number, pairing: TournamentPairing, at: Timestamp): TournamentTableDoc {
  const bye = (pairing.a === null) !== (pairing.b === null);
  return {
    table: n,
    a: pairing.a,
    b: pairing.b,
    matchId: null,
    result: null,
    winnerUid: bye ? (pairing.a ?? pairing.b) : null,
    loserUid: null,
    openedAt: null,
    finishedAt: bye ? at : null,
  };
}

/**
 * The table documents of a round, numbered from 1 in pairing order. A pairing with one seat is a
 * bye: it is decided from the start, its player through (`winnerUid`) with the round's opening time
 * as `finishedAt` and no match. A pairing with no seat at all (a field much smaller than the event's
 * size leaves some) is dropped: there is no table there.
 */
export function roundTables(pairings: TournamentPairing[], at: Timestamp): TournamentTableDoc[] {
  return pairings.filter((pairing) => pairing.a !== null || pairing.b !== null).map((pairing, index) => table(index + 1, pairing, at));
}

/** The first round of an elimination event from the seed order, best seed first. */
export function elimFirstTables(size: TournamentSize, seeds: string[], at: Timestamp): TournamentTableDoc[] {
  return roundTables(firstRoundPairings(size, seeds), at);
}

/**
 * The first round of a Swiss event from the seed order: the top half drawn against the bottom half.
 * An odd field gives its lowest seed the bye.
 */
export function swissFirstTables(seeds: string[], at: Timestamp): TournamentTableDoc[] {
  return roundTables(firstSwissPairings(seeds), at);
}

/** Each table's winner, in table order: the order an elimination round's pairings are taken in. */
export function roundWinnerUids(tables: TournamentTableDoc[]): (string | null)[] {
  return tables.map((table) => table.winnerUid);
}

/** The elimination tables of the round after `tables`: its winners paired in table order, byes resolved again. */
export function elimNextTables(tables: TournamentTableDoc[], at: Timestamp): TournamentTableDoc[] {
  return roundTables(pairUp(roundWinnerUids(tables)), at);
}

/** The Swiss tables of the next round from the standings: score order, no rematch if avoidable, byes resolved again. */
export function swissNextTables(standings: SwissStanding[], at: Timestamp): TournamentTableDoc[] {
  return roundTables(nextSwissPairings(standings), at);
}

/** The players who go through on a bye (one seat empty, the other filled): each takes a win and a Swiss point. */
export function byeWinners(tables: TournamentTableDoc[]): string[] {
  return tables
    .filter((t) => (t.a === null) !== (t.b === null))
    .map((t) => t.a ?? t.b)
    .filter((uid): uid is string => uid !== null);
}
