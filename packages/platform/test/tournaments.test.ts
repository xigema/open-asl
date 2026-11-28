import { describe, expect, it } from 'vitest';
import {
  TOURNAMENT_SIZES,
  compareStanding,
  elimRounds,
  firstRoundPairings,
  firstSwissPairings,
  nextSwissPairings,
  pairUp,
  swissStandings,
  tournamentRounds,
  tournamentSeedOrder,
  type TournamentRoundDoc,
  type TournamentTableDoc,
} from '../src/tournaments';

const table = (n: number, a: string | null, b: string | null, winner: 'a' | 'b' | 'draw' | null = null): TournamentTableDoc => ({
  table: n,
  a,
  b,
  matchId: null,
  result: winner,
  winnerUid: winner === 'a' ? a : winner === 'b' ? b : null,
  loserUid: winner === 'a' ? b : winner === 'b' ? a : null,
  openedAt: null,
  finishedAt: null,
});
const round = (n: number, tables: TournamentTableDoc[]): TournamentRoundDoc => ({ n, status: 'complete', opensAt: null, closesAt: null, tables });

describe('event shape', () => {
  it('offers four and eight player fields only', () => {
    expect([...TOURNAMENT_SIZES]).toEqual([4, 8]);
  });

  it('counts the rounds each format needs', () => {
    expect(elimRounds(4)).toBe(2);
    expect(elimRounds(8)).toBe(3);
    expect(tournamentRounds(4, 'elim')).toBe(2);
    expect(tournamentRounds(8, 'elim')).toBe(3);
    expect(tournamentRounds(4, 'swiss')).toBe(3);
    expect(tournamentRounds(8, 'swiss')).toBe(3);
  });
});

describe('elimination bracket', () => {
  it('the seed order puts the top seeds apart and adjacent slots in one table', () => {
    expect(tournamentSeedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(tournamentSeedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it('a full four-player field pairs seed 1 with 4 and seed 2 with 3', () => {
    expect(firstRoundPairings(4, ['a', 'b', 'c', 'd'])).toEqual([
      { a: 'a', b: 'd' },
      { a: 'b', b: 'c' },
    ]);
  });

  it('a short field leaves the byes to the strongest seeds', () => {
    expect(firstRoundPairings(4, ['a', 'b', 'c'])).toEqual([
      { a: 'a', b: null },
      { a: 'b', b: 'c' },
    ]);
  });

  it('the winners of a round meet in the next one, in table order', () => {
    expect(pairUp(['a', 'c'])).toEqual([{ a: 'a', b: 'c' }]);
  });
});

describe('Swiss pairings', () => {
  it('round one draws the top half against the bottom half', () => {
    expect(firstSwissPairings(['a', 'b', 'c', 'd'])).toEqual([
      { a: 'a', b: 'c' },
      { a: 'b', b: 'd' },
    ]);
    expect(firstSwissPairings(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])).toEqual([
      { a: 'a', b: 'e' },
      { a: 'b', b: 'f' },
      { a: 'c', b: 'g' },
      { a: 'd', b: 'h' },
    ]);
  });

  it('an odd field gives the bottom seed the bye', () => {
    expect(firstSwissPairings(['a', 'b', 'c', 'd', 'e'])).toEqual([
      { a: 'a', b: 'c' },
      { a: 'b', b: 'd' },
      { a: 'e', b: null },
    ]);
  });

  it('the standings count wins, draws, opponents, byes and Buchholz', () => {
    const standings = swissStandings(
      [
        { uid: 'a', seed: 1, wins: 2, losses: 0, draws: 0 },
        { uid: 'b', seed: 2, wins: 1, losses: 0, draws: 1 },
        { uid: 'c', seed: 3, wins: 0, losses: 1, draws: 1 },
        { uid: 'd', seed: 4, wins: 0, losses: 1, draws: 1 },
      ],
      [round(1, [table(1, 'a', 'b', 'a'), table(2, 'c', 'd', 'draw')]), round(2, [table(1, 'a', 'c', 'a'), table(2, 'b', 'd', 'b')])],
    );
    const byUid = new Map(standings.map((s) => [s.uid, s]));
    expect(byUid.get('a')).toMatchObject({ points: 2, wins: 2, opponents: ['b', 'c'], buchholz: 2 });
    expect(byUid.get('b')).toMatchObject({ points: 1.5, wins: 1, draws: 1, opponents: ['a', 'd'] });
    expect(byUid.get('c')).toMatchObject({ points: 0.5, draws: 1, opponents: ['d', 'a'] });
    expect(byUid.get('d')).toMatchObject({ points: 0.5, draws: 1, opponents: ['c', 'b'] });
  });

  it('orders by points, then Buchholz, then seed', () => {
    const base = { wins: 0, losses: 0, draws: 0, opponents: [], byed: false, buchholz: 0 };
    expect(compareStanding({ ...base, uid: 'a', seed: 1, points: 2 }, { ...base, uid: 'b', seed: 2, points: 1 })).toBeLessThan(0);
    expect(compareStanding({ ...base, uid: 'a', seed: 1, points: 1, buchholz: 3 }, { ...base, uid: 'b', seed: 2, points: 1, buchholz: 2 })).toBeLessThan(0);
    expect(compareStanding({ ...base, uid: 'a', seed: 3, points: 1 }, { ...base, uid: 'b', seed: 2, points: 1 })).toBeGreaterThan(0);
  });
});

describe('later Swiss rounds', () => {
  const standing = (uid: string, seed: number, points: number, opponents: string[], byed = false) => ({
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

  it('pairs in score order and avoids a rematch', () => {
    const tables = nextSwissPairings([
      standing('a', 1, 1, ['b']),
      standing('b', 2, 1, ['a']),
      standing('c', 3, 1, ['d']),
      standing('d', 4, 1, ['c']),
    ]);
    expect(tables).toHaveLength(2);
    const pairs = tables.map((t) => [t.a, t.b].sort().join(''));
    expect(pairs.sort()).toEqual(['ac', 'bd']);
  });

  it('gives the bye to the lowest-ranked player who has not had one', () => {
    const tables = nextSwissPairings([
      standing('a', 1, 2, ['b']),
      standing('b', 2, 1.5, ['a']),
      standing('c', 3, 1, ['d']),
      standing('d', 4, 0.5, ['c'], true),
      standing('e', 5, 0, ['a']),
    ]);
    expect(tables).toHaveLength(3);
    expect(tables.find((t) => t.b === null)?.a).toBe('e');
  });

  it('falls back to a rematch rather than leave a player unpaired', () => {
    const tables = nextSwissPairings([standing('a', 1, 1, ['b']), standing('b', 2, 1, ['a'])]);
    expect(tables).toEqual([{ a: 'a', b: 'b' }]);
  });
});
