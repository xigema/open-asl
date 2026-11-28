import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import {
  compareStanding,
  firstRoundPairings,
  swissStandings,
  type SwissStanding,
  type TournamentDoc,
  type TournamentTableDoc,
} from '@asl/platform';
import {
  DEFAULT_ROUND_MINUTES,
  byeWinners,
  clampRoundMinutes,
  elimFirstTables,
  elimNextTables,
  pointsOf,
  roundScenarioOf,
  roundTables,
  roundWinnerUids,
  roundsOf,
  seedOrder,
  swissFirstTables,
  swissNextTables,
} from '../src/lib/bracket';

const at = Timestamp.fromMillis(Date.UTC(2026, 10, 26, 20, 0, 0));

/** A table the host has already settled: `winnerUid` went through, the other seat lost. */
const decided = (table: number, winnerUid: string): TournamentTableDoc => ({
  table,
  a: winnerUid,
  b: `loser${table}`,
  matchId: `match${table}`,
  result: 'a',
  winnerUid,
  loserUid: `loser${table}`,
  openedAt: at,
  finishedAt: at,
});

/** The opening of a four-player elimination bracket: seed 1 plays 4, seed 2 plays 3. */
describe('elimFirstTables', () => {
  it('numbers a full field as two tables, nobody through yet', () => {
    const tables = elimFirstTables(4, ['u1', 'u2', 'u3', 'u4'], at);
    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({ table: 1, a: 'u1', b: 'u4', winnerUid: null, finishedAt: null });
    expect(tables[1]).toMatchObject({ table: 2, a: 'u2', b: 'u3', winnerUid: null, finishedAt: null });
    expect(roundWinnerUids(tables)).toEqual([null, null]);
    expect(byeWinners(tables)).toEqual([]);
  });

  it('sends the odd entrant of three through on a bye', () => {
    const tables = elimFirstTables(4, ['u1', 'u2', 'u3'], at);
    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({ table: 1, a: 'u1', b: null, winnerUid: 'u1', result: null, finishedAt: at });
    expect(tables[1]).toMatchObject({ table: 2, a: 'u2', b: 'u3', winnerUid: null, finishedAt: null });
    expect(roundWinnerUids(tables)).toEqual(['u1', null]);
    expect(byeWinners(tables)).toEqual(['u1']);
  });

  it('drops the wholly empty tables a small field leaves in a big bracket', () => {
    // Two players in an eight bracket: the seed order puts them far apart, so only two tables exist.
    const tables = roundTables(firstRoundPairings(8, ['u1', 'u2']), at);
    expect(tables).toHaveLength(2);
    expect(tables.map((t) => t.table)).toEqual([1, 2]);
    expect(tables.every((t) => t.winnerUid !== null && t.finishedAt === at)).toBe(true);
    expect(byeWinners(tables)).toEqual(['u1', 'u2']);
  });
});

/** The next elimination round: the previous one's winners, in table order, paired up. */
describe('elimNextTables', () => {
  it('advances a settled four-player first round to the final', () => {
    // The host records the higher seed as the winner of each table.
    const played = elimFirstTables(4, ['u1', 'u2', 'u3', 'u4'], at).map((table) => ({
      ...table,
      matchId: `m${table.table}`,
      result: 'a' as const,
      winnerUid: table.a,
      loserUid: table.b,
      finishedAt: at,
    }));
    const final = elimNextTables(played, at);
    expect(final).toHaveLength(1);
    expect(final[0]).toMatchObject({ table: 1, a: 'u1', b: 'u2', winnerUid: null });
  });

  it('pairs the winners in table order for the final', () => {
    const final = elimNextTables([decided(1, 'u1'), decided(2, 'u3')], at);
    expect(final).toHaveLength(1);
    expect(final[0]).toMatchObject({ table: 1, a: 'u1', b: 'u3', winnerUid: null, finishedAt: null });
  });

  it('carries an odd winner through on a bye', () => {
    const next = elimNextTables([decided(1, 'u1'), decided(2, 'u3'), decided(3, 'u5')], at);
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ a: 'u1', b: 'u3', winnerUid: null });
    expect(next[1]).toMatchObject({ a: 'u5', b: null, winnerUid: 'u5', finishedAt: at });
    expect(byeWinners(next)).toEqual(['u5']);
  });
});

/** A player as the Swiss pairing sees them. */
const standing = (uid: string, seed: number, points: number, opponents: string[], byed = false): SwissStanding => ({
  uid,
  seed,
  points,
  wins: points,
  losses: 0,
  draws: 0,
  opponents,
  byed,
  buchholz: 0,
});

/** The Swiss first round draws the top half against the bottom half, a bye for an odd field. */
describe('swissFirstTables', () => {
  it('draws the top half against the bottom half', () => {
    const four = swissFirstTables(['u1', 'u2', 'u3', 'u4'], at);
    expect(four.map((t) => [t.a, t.b])).toEqual([
      ['u1', 'u3'],
      ['u2', 'u4'],
    ]);
    const eight = swissFirstTables(['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'], at);
    expect(eight.map((t) => [t.a, t.b])).toEqual([
      ['u1', 'u5'],
      ['u2', 'u6'],
      ['u3', 'u7'],
      ['u4', 'u8'],
    ]);
  });

  it('gives the bottom seed the bye in an odd field', () => {
    const tables = swissFirstTables(['u1', 'u2', 'u3'], at);
    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({ a: 'u1', b: 'u2', winnerUid: null });
    expect(tables[1]).toMatchObject({ a: 'u3', b: null, winnerUid: 'u3', finishedAt: at });
    expect(byeWinners(tables)).toEqual(['u3']);
  });
});

/** The later Swiss rounds pair in score order, avoid rematches and hand the bye to the lowest player without one. */
describe('swissNextTables', () => {
  it('pairs in score order, avoiding a rematch', () => {
    const tables = swissNextTables(
      [standing('a', 1, 1, ['b']), standing('b', 2, 1, ['a']), standing('c', 3, 0, ['d']), standing('d', 4, 0, ['c'])],
      at,
    );
    expect(tables).toHaveLength(2);
    expect(tables.map((t) => [t.a, t.b])).toEqual([
      ['a', 'c'],
      ['b', 'd'],
    ]);
  });

  it('gives the bye to the lowest-ranked player who has not had one', () => {
    const tables = swissNextTables(
      [
        standing('a', 1, 2, ['b']),
        standing('b', 2, 1.5, ['a']),
        standing('c', 3, 1, ['d']),
        standing('d', 4, 0.5, ['c'], true),
        standing('e', 5, 0, ['a']),
      ],
      at,
    );
    expect(tables).toHaveLength(3);
    expect(tables.find((t) => t.b === null)?.a).toBe('e');
    expect(byeWinners(tables)).toEqual(['e']);
  });
});

/**
 * Whole events driven the way the callables drive them: lay a round out, credit its byes, settle its
 * tables, then pair the next round from the standings. Nothing here touches Firestore.
 */
describe('a complete event', () => {
  it('plays a four-player elimination bracket out to its champion', () => {
    const settle = (tables: TournamentTableDoc[]) =>
      tables.map((table) => ({ ...table, result: 'a' as const, winnerUid: table.a, loserUid: table.b, finishedAt: at }));
    const semifinals = settle(elimFirstTables(4, ['u1', 'u2', 'u3', 'u4'], at));
    expect(roundWinnerUids(semifinals)).toEqual(['u1', 'u2']);
    const final = elimNextTables(semifinals, at);
    expect(final).toHaveLength(1);
    expect(roundWinnerUids(settle(final))).toEqual(['u1']);
  });

  /** An entry as the Swiss flow keeps it: its record, its points and its seed. */
  interface Record {
    seed: number;
    wins: number;
    losses: number;
    draws: number;
    points: number;
  }

  /** Play a Swiss event out: side A takes every game, and each round's byes are credited when it is laid out. */
  const playSwiss = (seeds: string[], rounds: number) => {
    const records = new Map<string, Record>();
    seeds.forEach((uid, index) => records.set(uid, { seed: index + 1, wins: 0, losses: 0, draws: 0, points: 0 }));
    const entries = () => [...records].map(([uid, record]) => ({ uid, ...record }));
    const played: { tables: TournamentTableDoc[] }[] = [];
    let tables = swissFirstTables(seeds, at);
    for (let n = 1; n <= rounds; n += 1) {
      for (const uid of byeWinners(tables)) {
        const record = records.get(uid)!;
        record.wins += 1;
        record.points += 1;
      }
      const settled = tables.map((table) =>
        table.a && table.b ? { ...table, result: 'a' as const, winnerUid: table.a, loserUid: table.b, finishedAt: at } : table,
      );
      for (const table of settled) {
        if (!table.a || !table.b) continue;
        records.get(table.a)!.wins += 1;
        records.get(table.a)!.points += 1;
        records.get(table.b)!.losses += 1;
      }
      played.push({ tables: settled });
      if (n === rounds) break;
      tables = swissNextTables(swissStandings(entries(), played), at);
    }
    const standings = [...swissStandings(entries(), played)].sort(compareStanding);
    return { records, played, standings };
  };

  it('plays three Swiss rounds over a full field, never repeating an opponent', () => {
    const { played, standings } = playSwiss(['a', 'b', 'c', 'd'], 3);
    expect(played).toHaveLength(3);
    expect(played.every((round) => round.tables.length === 2)).toBe(true);
    expect(standings).toHaveLength(4);
    for (const row of standings) expect(new Set(row.opponents).size).toBe(row.opponents.length);
    // The champion is the top of the final standings.
    expect(standings[0]!.points).toBeGreaterThanOrEqual(standings[1]!.points);
  });

  it('credits a bye as a win and a point in an odd field, one bye a round', () => {
    const { records, played, standings } = playSwiss(['a', 'b', 'c', 'd', 'e'], 3);
    expect(standings).toHaveLength(5);
    for (const round of played) expect(byeWinners(round.tables)).toHaveLength(1);
    const games = played.reduce((total, round) => total + round.tables.filter((t) => t.a && t.b).length, 0);
    const byes = played.reduce((total, round) => total + byeWinners(round.tables).length, 0);
    // Every game pays one point in total and every bye one, so the field's points add up exactly.
    const scored = [...records.values()].reduce((total, record) => total + record.points, 0);
    expect(scored).toBe(games + byes);
    // Everyone was in exactly one table or bye each round.
    expect([...records.keys()].every((uid) => played.every((round) => round.tables.some((t) => t.a === uid || t.b === uid)))).toBe(true);
  });
});

/** The Elo seeding behind startTournament. */
describe('seedOrder', () => {
  it('puts the strongest first and breaks ties by uid', () => {
    const seeds = seedOrder([
      { uid: 'b', elo: 1200 },
      { uid: 'a', elo: 1400 },
      { uid: 'c', elo: 1200 },
    ]);
    expect(seeds).toEqual(['a', 'b', 'c']);
  });

  it('is independent of the order the entries are read in', () => {
    const entrants = [
      { uid: 'u3', elo: 1100 },
      { uid: 'u1', elo: 1500 },
      { uid: 'u2', elo: 1300 },
    ];
    expect(seedOrder(entrants)).toEqual(seedOrder([...entrants].reverse()));
  });
});

/** The scenario a round is played on: the round's own, the event's list, or a legacy single scenario. */
describe('roundScenarioOf', () => {
  const perRound: Pick<TournamentDoc, 'scenarios' | 'scenarioId' | 'balance'> = {
    scenarios: [
      { scenarioId: 's1', balance: [] },
      { scenarioId: 's2', balance: ['attack-battalion'] },
      { scenarioId: 's3', balance: [] },
    ],
  };

  it('takes the per-round scenario of the event, and the round own one when it has it', () => {
    expect(roundScenarioOf(perRound, 2)).toEqual({ scenarioId: 's2', balance: ['attack-battalion'] });
    expect(roundScenarioOf(perRound, 1, { scenarioId: 'other', balance: [] })).toEqual({ scenarioId: 'other', balance: [] });
  });

  it('falls back to the single scenario of an event created before per-round scenarios', () => {
    // A document written by the old backend: no `scenarios`/`rounds`, one scenario for the bracket.
    const legacy = { scenarioId: 'old-scenario', balance: ['b'] } as unknown as Pick<TournamentDoc, 'scenarios' | 'scenarioId' | 'balance'>;
    expect(roundScenarioOf(legacy, 3)).toEqual({ scenarioId: 'old-scenario', balance: ['b'] });
    // A round of such an event may itself have no scenario.
    expect(roundScenarioOf(legacy, 1, {})).toEqual({ scenarioId: 'old-scenario', balance: ['b'] });
  });

  it('reports a malformed document rather than guessing', () => {
    expect(roundScenarioOf({ scenarios: [] }, 1)).toEqual({ scenarioId: null, balance: [] });
  });
});

/** How many rounds an event plays, including documents written before `rounds` existed. */
describe('roundsOf', () => {
  const event = (overrides: Partial<Pick<TournamentDoc, 'format' | 'size' | 'rounds'>>) =>
    ({ format: 'elim', size: 4, rounds: 2, ...overrides }) as Pick<TournamentDoc, 'format' | 'size' | 'rounds'>;

  it('takes the stored round count', () => {
    expect(roundsOf(event({}))).toBe(2);
    expect(roundsOf(event({ size: 8, rounds: 3 }))).toBe(3);
  });

  it('works the count out for a legacy document', () => {
    expect(roundsOf(event({ rounds: undefined as unknown as number }))).toBe(2);
    expect(roundsOf(event({ size: 8, rounds: undefined as unknown as number }))).toBe(3);
    expect(roundsOf(event({ format: 'swiss', rounds: undefined as unknown as number }))).toBe(3);
  });
});

/** Swiss points: stored when the entry carries them, otherwise from its record. */
describe('pointsOf', () => {
  it('prefers the stored points', () => {
    expect(pointsOf({ points: 2.5, wins: 0, draws: 0 })).toBe(2.5);
  });

  it('works old entries out from their record', () => {
    expect(pointsOf({ wins: 2, draws: 0 })).toBe(2);
    expect(pointsOf({ wins: 1, draws: 1 })).toBe(1.5);
  });
});

/** The host sets the round clock: one to eight hours, four by default. */
describe('clampRoundMinutes', () => {
  it('defaults a missing or non-numeric length to four hours', () => {
    expect(DEFAULT_ROUND_MINUTES).toBe(240);
    expect(clampRoundMinutes(undefined)).toBe(DEFAULT_ROUND_MINUTES);
    expect(clampRoundMinutes(null)).toBe(DEFAULT_ROUND_MINUTES);
    expect(clampRoundMinutes('120')).toBe(DEFAULT_ROUND_MINUTES);
    expect(clampRoundMinutes(Number.NaN)).toBe(DEFAULT_ROUND_MINUTES);
  });

  it('clamps into the supported one to eight hour span', () => {
    expect(clampRoundMinutes(60)).toBe(60);
    expect(clampRoundMinutes(480)).toBe(480);
    expect(clampRoundMinutes(30)).toBe(60);
    expect(clampRoundMinutes(999)).toBe(480);
    expect(clampRoundMinutes(120.4)).toBe(120);
  });
});
