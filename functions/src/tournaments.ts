/**
 * Player-run tournaments: a host lays out a 4 or 8 player field from the lobby, single elimination or
 * Swiss, opens each table as an ordinary Live online match and settles the result by hand.
 *
 * Every round is played on its own scenario: the host picks one scenario per round when creating the
 * event (`tournaments/{id}.scenarios`, one entry per round) and the round document carries its own as
 * it is laid out. Events created before that carry a single scenario for the whole bracket, and are
 * read through the same fallback so they keep playing. The games are normal matches
 * (`matches/{id}` carrying `tournamentId` / `tournamentRound` / `tournamentTable`), created exactly
 * like an invite's match so the usual clock, views, scoring and report pipeline applies. This module
 * never writes a match's result: the host records the outcome once the match is over, which keeps
 * tournaments out of the scoring triggers. The event itself is `tournaments/{id}` with its `entries`
 * and `rounds` subcollections (shapes in @asl/platform).
 *
 * A table won on a bye counts as a win and, in Swiss, a point. Swiss entries also carry `points`
 * (a win 1, a draw half) so the standings, the next round's pairings and the champion all come out of
 * the platform's Swiss helpers; a Swiss table may be recorded as a draw, an elimination table cannot.
 */
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { Timestamp, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import {
  COL,
  TOURNAMENT_SIZES,
  compareStanding,
  isRoundComplete,
  isTableDecided,
  swissStandings,
  tournamentRounds,
  type MatchDoc,
  type Seat,
  type SwissEntry,
  type TournamentDoc,
  type TournamentEntryDoc,
  type TournamentFormat,
  type TournamentRoundDoc,
  type TournamentScenario,
  type TournamentSize,
  type TournamentTableDoc,
  type UserDoc,
} from '@asl/platform';
import { db, now } from './lib/app';
import { requireMember, requireString } from './lib/auth';
import {
  byeWinners,
  clampRoundMinutes,
  elimFirstTables,
  elimNextTables,
  pointsOf,
  roundScenarioOf,
  roundWinnerUids,
  roundsOf,
  seedOrder,
  swissFirstTables,
  swissNextTables,
} from './lib/bracket';
import { firstDeadline } from './lib/clock';
import { drawSide, otherSide, prepareScenario, requireRuleset } from './lib/scenarios';
import { readUser, requireFree } from './lib/users';
import { baseMatch, forViews, matchRef } from './matches';
import { seedNewOnlineMatch } from './lib/viewStore';
import { bi } from './i18n/zh';

const tournamentRef = (id: string) => db.collection(COL.tournaments).doc(id) as DocumentReference<TournamentDoc>;
const entryRef = (id: string, uid: string) =>
  tournamentRef(id).collection(COL.tournamentEntries).doc(uid) as DocumentReference<TournamentEntryDoc>;
const roundRef = (id: string, n: number) =>
  tournamentRef(id).collection(COL.tournamentRounds).doc(String(n)) as DocumentReference<TournamentRoundDoc>;

/** A request's integer field (`round`, `table`, ...) with an inclusive range. */
function requireInt(value: unknown, name: string, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpsError('invalid-argument', `${name} must be an integer between ${min} and ${max}.`);
  return n;
}

const seat = (uid: string, user: UserDoc): Seat => ({ uid, displayName: user.displayName });

/** An entry document with its reference, as the entry reads inside a transaction hand it back. */
interface EntryRecord {
  ref: DocumentReference<TournamentEntryDoc>;
  data: TournamentEntryDoc;
}

/** A change to an entry's record and Swiss points, applied once per transaction (a bye can follow a win). */
interface EntryDelta {
  wins: number;
  losses: number;
  draws: number;
  points: number;
}

/** Add a change to a player's pending delta. */
function bump(deltas: Map<string, EntryDelta>, uid: string, change: Partial<EntryDelta>): void {
  const current = deltas.get(uid) ?? { wins: 0, losses: 0, draws: 0, points: 0 };
  deltas.set(uid, {
    wins: current.wins + (change.wins ?? 0),
    losses: current.losses + (change.losses ?? 0),
    draws: current.draws + (change.draws ?? 0),
    points: current.points + (change.points ?? 0),
  });
}

/** The fields an entry's delta writes, worked out from what the entry held before. */
function withDelta(entry: TournamentEntryDoc, delta: EntryDelta): Partial<TournamentEntryDoc> {
  return {
    wins: (entry.wins ?? 0) + delta.wins,
    losses: (entry.losses ?? 0) + delta.losses,
    draws: (entry.draws ?? 0) + delta.draws,
    points: pointsOf(entry) + delta.points,
  };
}

/** Credit a win and a Swiss point to every player who goes through on a bye in a freshly laid out round. */
function creditByes(tables: TournamentTableDoc[], deltas: Map<string, EntryDelta>): void {
  for (const uid of byeWinners(tables)) bump(deltas, uid, { wins: 1, points: 1 });
}

/** Write the pending entry deltas; a stale table for a player no longer entered is skipped. */
function writeEntryDeltas(tx: Transaction, entries: Map<string, EntryRecord>, deltas: Map<string, EntryDelta>): void {
  for (const [uid, delta] of deltas) {
    const entry = entries.get(uid);
    if (!entry) continue;
    tx.update(entry.ref, withDelta(entry.data, delta));
  }
}

/** The scenario a round is played on; old events without a per-round list fall back to their single one. */
function requireRoundScenario(tournament: TournamentDoc, n: number, round?: TournamentRoundDoc): { scenarioId: string; balance: string[] } {
  const { scenarioId, balance } = roundScenarioOf(tournament, n, round);
  if (!scenarioId) throw new HttpsError('failed-precondition', bi('That tournament has no scenario for that round.'));
  return { scenarioId, balance };
}

/** A round document: its scenario, its tables (built at the round's opening moment) and its open/close times. */
function newRound(
  n: number,
  tables: TournamentTableDoc[],
  scenario: { scenarioId: string; balance: string[] },
  at: Timestamp,
  roundMinutes: number,
): TournamentRoundDoc {
  return {
    n,
    status: 'pending',
    opensAt: at,
    closesAt: Timestamp.fromMillis(at.toMillis() + roundMinutes * 60_000),
    scenarioId: scenario.scenarioId,
    balance: scenario.balance,
    tables,
  };
}

/** Read a tournament and require the caller to be its host. */
function requireHost(tournament: TournamentDoc | undefined, uid: string): TournamentDoc {
  if (!tournament) throw new HttpsError('not-found', bi('No such tournament.'));
  if (tournament.hostUid !== uid) throw new HttpsError('permission-denied', bi('Only the host can run that tournament.'));
  return tournament;
}

/**
 * Create an event in registration: its name, format and field size, one scenario for every round (they
 * must all be playable and on the same ruleset) and the round length.
 */
export const createTournament = onCall(async (req) => {
  const auth = requireMember(req);
  const { uid } = auth;
  const name = requireString(req.data?.name, 'name', 60).trim();
  if (!name) throw new HttpsError('invalid-argument', bi('Give the tournament a name.'));
  const askedFormat = req.data?.format ?? 'elim';
  if (askedFormat !== 'elim' && askedFormat !== 'swiss') throw new HttpsError('invalid-argument', "format must be 'elim' or 'swiss'.");
  const format = askedFormat as TournamentFormat;
  const askedSize = req.data?.size ?? 4;
  if (!TOURNAMENT_SIZES.includes(askedSize as TournamentSize)) throw new HttpsError('invalid-argument', bi('A tournament has 4 or 8 players.'));
  const size = askedSize as TournamentSize;
  const rounds = tournamentRounds(size, format);
  const askedScenarios: unknown = req.data?.scenarioIds;
  if (!Array.isArray(askedScenarios) || askedScenarios.length !== rounds) {
    throw new HttpsError('invalid-argument', `Choose one scenario for each of the ${rounds} rounds.`);
  }
  // Every round's scenario must be playable and belong to the same ruleset as the rest.
  const prepared = askedScenarios.map((asked) => {
    const { scenario, balance } = prepareScenario(asked, undefined);
    return { scenarioId: scenario.id, balance, rulesetId: requireRuleset(auth, scenario, req.data?.rulesetId) };
  });
  const rulesetId = prepared[0]!.rulesetId;
  if (prepared.some((round) => round.rulesetId !== rulesetId)) {
    throw new HttpsError('invalid-argument', bi('Every round of a tournament must be played on the same ruleset.'));
  }
  const scenarios: TournamentScenario[] = prepared.map(({ scenarioId, balance }) => ({ scenarioId, balance }));
  // The host's chosen round length; the lobby only offers 1-8 hours, anything else clamps into it.
  const roundMinutes = clampRoundMinutes(req.data?.roundMinutes);
  const id = db.collection(COL.tournaments).doc().id;
  await db.runTransaction(async (tx) => {
    const host = await readUser(tx, uid);
    const tournament: TournamentDoc = {
      name,
      rulesetId,
      format,
      size,
      status: 'registration',
      hostUid: uid,
      hostNickname: host.data.displayName,
      scenarios,
      rounds,
      roundMinutes,
      currentRound: 0,
      entryCount: 0,
      winnerUid: null,
      createdAt: now(),
      updatedAt: now(),
      completedAt: null,
      // Round one mirrored on the fields events created before per-round scenarios carry, so an older
      // client still names the scenario it will be played on.
      scenarioId: scenarios[0]!.scenarioId,
      balance: scenarios[0]!.balance,
    };
    tx.create(tournamentRef(id), tournament);
  });
  return { tournamentId: id };
});

/** Enter an event while registration is open, up to its size. */
export const joinTournament = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = (await tx.get(document)).data();
    if (!tournament) throw new HttpsError('not-found', bi('No such tournament.'));
    if (tournament.status !== 'registration') throw new HttpsError('failed-precondition', bi('Registration for that tournament is closed.'));
    if (tournament.entryCount >= tournament.size) throw new HttpsError('failed-precondition', bi('That tournament is full.'));
    const entryDocument = entryRef(id, uid);
    if ((await tx.get(entryDocument)).exists) throw new HttpsError('already-exists', bi('You are already entered in that tournament.'));
    const me = await readUser(tx, uid);
    const entry: TournamentEntryDoc = {
      uid,
      nickname: me.data.displayName,
      seed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      points: 0,
      withdrawn: false,
      joinedAt: now(),
    };
    tx.set(entryDocument, entry);
    tx.update(document, { entryCount: tournament.entryCount + 1, updatedAt: now() });
  });
  return { joined: true as const };
});

/** Withdraw from an event before it starts. Only the caller's own entry, so no other player can be dropped. */
export const leaveTournament = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = (await tx.get(document)).data();
    if (!tournament) throw new HttpsError('not-found', bi('No such tournament.'));
    if (tournament.status !== 'registration') throw new HttpsError('failed-precondition', bi('The field is closed; you can no longer withdraw.'));
    const entryDocument = entryRef(id, uid);
    const entry = await tx.get(entryDocument);
    // Idempotent: an entry that is already gone leaves the count alone.
    if (!entry.exists) return;
    tx.delete(entryDocument);
    tx.update(document, { entryCount: Math.max(0, tournament.entryCount - 1), updatedAt: now() });
  });
  return { left: true as const };
});

/**
 * Close registration and lay out the first round: seeds by Elo (strongest first), then the first
 * round's pairings — the bracket's seed order for elimination, the top half against the bottom half
 * for Swiss. Fewer than `size` players are allowed; every empty seat is a bye, decided at once with
 * its win and Swiss point, and a first round of nothing but byes is complete before it starts, so the
 * following rounds are laid out until one has a table to play.
 */
export const startTournament = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = requireHost((await tx.get(document)).data(), uid);
    if (tournament.status !== 'registration') throw new HttpsError('failed-precondition', bi('That tournament has already started.'));
    const entries = (await tx.get(document.collection(COL.tournamentEntries))).docs.map((snap) => ({
      ref: snap.ref as DocumentReference<TournamentEntryDoc>,
      data: snap.data() as TournamentEntryDoc,
    }));
    // A withdrawn entry is no longer part of the field and is never paired.
    const field = entries.filter((entry) => !entry.data.withdrawn);
    if (field.length < 2) throw new HttpsError('failed-precondition', bi('A tournament needs at least two players.'));
    if (field.length > tournament.size) throw new HttpsError('failed-precondition', bi('More players are entered than the field holds.'));
    const users = await Promise.all(field.map((entry) => readUser(tx, entry.data.uid)));
    const seeds = seedOrder(field.map((entry, index) => ({ uid: entry.data.uid, elo: users[index]!.data.elo })));
    const fieldByUid = new Map(field.map((entry) => [entry.data.uid, entry] as const));
    const deltas = new Map<string, EntryDelta>();
    const swiss = tournament.format === 'swiss'; // documents written before formats existed are elimination
    const at = Timestamp.now();
    let n = 1;
    let round = newRound(
      1,
      swiss ? swissFirstTables(seeds, at) : elimFirstTables(tournament.size, seeds, at),
      requireRoundScenario(tournament, 1),
      at,
      tournament.roundMinutes,
    );
    creditByes(round.tables, deltas);
    // A field far short of the event's size can leave a first round of nothing but byes: it is over
    // before it starts (only an elimination bracket can do that; Swiss always pairs the field), so
    // lay out the following rounds until one has a table to play, marking the skipped ones complete.
    for (;;) {
      const complete = isRoundComplete(round);
      tx.set(roundRef(id, n), complete ? { ...round, status: 'complete' } : round);
      if (!complete) break;
      const winners = roundWinnerUids(round.tables);
      if (winners.length <= 1) {
        // Degenerate: one entrant left standing with nobody to play.
        writeSeeds(tx, fieldByUid, seeds, deltas);
        tx.update(document, { status: 'complete', currentRound: n, winnerUid: winners[0] ?? null, completedAt: now(), updatedAt: now() });
        return;
      }
      n += 1;
      round = newRound(n, elimNextTables(round.tables, at), requireRoundScenario(tournament, n), at, tournament.roundMinutes);
      creditByes(round.tables, deltas);
    }
    writeSeeds(tx, fieldByUid, seeds, deltas);
    tx.update(document, { status: 'running', currentRound: n, updatedAt: now() });
  });
  return { started: true as const };
});

/** Write the seed of every entrant, along with any bye points the first round's byes earned. */
function writeSeeds(tx: Transaction, entries: Map<string, EntryRecord>, seeds: string[], deltas: Map<string, EntryDelta>): void {
  const bySeed = new Map(seeds.map((seedUid, index) => [seedUid, index + 1] as const));
  for (const [uid, entry] of entries) {
    const delta = deltas.get(uid);
    tx.update(entry.ref, { seed: bySeed.get(uid) ?? 0, ...(delta ? withDelta(entry.data, delta) : {}) });
  }
}

/**
 * Open one table of the round in progress as a Live online match. The two players are drawn a side
 * at random and both must be free; the match carries the round's scenario and its balance (the
 * event's single scenario for tournaments created before per-round scenarios). Idempotent: a table
 * that already has a match returns that match instead of creating a second one.
 */
export const openTournamentMatch = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  // The bound is only a sanity check on the request: the round document decides what exists (a
  // legacy sixteen-player event can have more rounds than this build creates).
  const roundN = requireInt(req.data?.round, 'round', 1, 8);
  const tableNo = requireInt(req.data?.table, 'table', 1, 16);
  const matchDocument = matchRef(db.collection(COL.matches).doc().id);
  const matchId = await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = requireHost((await tx.get(document)).data(), uid);
    if (tournament.status !== 'running') throw new HttpsError('failed-precondition', bi('That tournament is not running.'));
    const roundDocument = roundRef(id, roundN);
    const round = (await tx.get(roundDocument)).data();
    if (!round) throw new HttpsError('not-found', bi('No such round.'));
    const index = round.tables.findIndex((t) => t.table === tableNo);
    if (index < 0) throw new HttpsError('not-found', bi('No such table.'));
    const table = round.tables[index]!;
    if (table.matchId) return table.matchId;
    if (roundN !== tournament.currentRound) throw new HttpsError('failed-precondition', bi('That is not the round in progress.'));
    if (isTableDecided(table)) throw new HttpsError('failed-precondition', bi('That table is already settled.'));
    if (!table.a || !table.b) throw new HttpsError('failed-precondition', bi('That table has a bye; there is nobody to play.'));
    const [playerA, playerB] = await Promise.all([readUser(tx, table.a), readUser(tx, table.b)]);
    requireFree(playerA.data, 'they');
    requireFree(playerB.data, 'they');
    // The round names its own scenario; a round written before that, and old events, fall back to the
    // event's per-round list and then its single scenario.
    const { scenarioId, balance: roundBalance } = requireRoundScenario(tournament, roundN, round);
    const { scenario, balance, versionHash } = prepareScenario(scenarioId, roundBalance);
    const side = drawSide(scenario);
    const seats: Record<string, Seat | null> = {
      [side]: seat(table.a, playerA.data),
      [otherSide(scenario, side)]: seat(table.b, playerB.data),
    };
    const { doc, seed } = forViews(await baseMatch(tx, scenario, balance, versionHash, uid, 'friendly', 'public'), scenario);
    const match: MatchDoc = {
      ...doc,
      mode: 'online',
      status: 'active',
      playerIds: [table.a, table.b],
      seats,
      pace: 'live',
      deadline: null,
      tournamentId: id,
      tournamentRound: roundN,
      tournamentTable: tableNo,
    };
    match.deadline = firstDeadline(match, scenario);
    const tables = round.tables.map((t) =>
      t.table === tableNo ? { ...t, matchId: matchDocument.id, openedAt: Timestamp.now() } : t,
    );
    tx.create(matchDocument, match);
    seedNewOnlineMatch(tx, matchDocument, scenario, seed, match);
    tx.update(playerA.ref, { activeMatchId: matchDocument.id, updatedAt: now() });
    tx.update(playerB.ref, { activeMatchId: matchDocument.id, updatedAt: now() });
    tx.update(roundDocument, { tables, status: 'running' });
    tx.update(document, { updatedAt: now() });
    return matchDocument.id;
  });
  return { matchId };
});

/**
 * The host records how a table ended: a winner on either side, or (Swiss only) a draw with
 * `winnerUid: null`. The records change; when the round is fully settled the next round's tables are
 * laid out, or the event is over with its champion. Byes were settled when the round was built.
 *
 * Elimination: each round's winners are paired in table order; the last one standing is champion.
 * Swiss: the standings (points, Buchholz, seed) decide the pairings of the next round, and after the
 * last round the top of the standings is champion.
 *
 * The table's match is never scored here. A match still live when the host settles its table is
 * abandoned (a no-show or a table the players walked away from): the event gets its result and both
 * players are freed for the next round, without a rating change or a report. A table already settled
 * is left as it is and reported as success, so a repeated click cannot count a win twice.
 */
export const resolveTournamentTable = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  const roundN = requireInt(req.data?.round, 'round', 1, 8);
  const tableNo = requireInt(req.data?.table, 'table', 1, 16);
  const askedWinner: unknown = req.data?.winnerUid;
  if (askedWinner !== null && typeof askedWinner !== 'string') {
    throw new HttpsError('invalid-argument', bi('winnerUid must be one of the two players, or null for a Swiss draw.'));
  }
  const winnerUid = askedWinner as string | null;
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = requireHost((await tx.get(document)).data(), uid);
    if (tournament.status !== 'running') throw new HttpsError('failed-precondition', bi('That tournament is not running.'));
    const roundDocument = roundRef(id, roundN);
    const round = (await tx.get(roundDocument)).data();
    if (!round) throw new HttpsError('not-found', bi('No such round.'));
    const index = round.tables.findIndex((t) => t.table === tableNo);
    if (index < 0) throw new HttpsError('not-found', bi('No such table.'));
    const table = round.tables[index]!;
    // Idempotent: a settled table (a bye included) is left as it is and reported as success.
    if (isTableDecided(table)) return;
    if (roundN !== tournament.currentRound) throw new HttpsError('failed-precondition', bi('That is not the round in progress.'));
    if (!table.a || !table.b) throw new HttpsError('failed-precondition', bi('That table has a bye; it settles itself.'));
    const swiss = tournament.format === 'swiss'; // documents written before formats existed are elimination
    if (winnerUid === null && !swiss) {
      throw new HttpsError('invalid-argument', bi('An elimination table needs a winner; only a Swiss table can be drawn.'));
    }
    if (winnerUid !== null && winnerUid !== table.a && winnerUid !== table.b) {
      throw new HttpsError('invalid-argument', bi('The winner must be one of the two players at that table.'));
    }
    // Reads before any write: every entry's record (Swiss standings and byes need the whole field),
    // both players, the live match and the rounds played so far.
    const entries = new Map(
      (await tx.get(document.collection(COL.tournamentEntries))).docs.map(
        (snap) => [snap.id, { ref: snap.ref as DocumentReference<TournamentEntryDoc>, data: snap.data() as TournamentEntryDoc }] as const,
      ),
    );
    const [playerA, playerB] = await Promise.all([readUser(tx, table.a), readUser(tx, table.b)]);
    const liveMatch = table.matchId ? ((await tx.get(matchRef(table.matchId))).data() as MatchDoc | undefined) : undefined;
    const playedRounds: TournamentRoundDoc[] = [];
    if (swiss) {
      for (let k = 1; k < roundN; k += 1) {
        const earlier = (await tx.get(roundRef(id, k))).data();
        if (earlier) playedRounds.push(earlier);
      }
    }
    const finishedAt = Timestamp.now();
    const deltas = new Map<string, EntryDelta>();
    let settled: TournamentTableDoc;
    if (winnerUid === null) {
      // A Swiss draw: each player takes half a point, nobody moves on.
      bump(deltas, table.a, { draws: 1, points: 0.5 });
      bump(deltas, table.b, { draws: 1, points: 0.5 });
      settled = { ...table, result: 'draw', winnerUid: null, loserUid: null, finishedAt };
    } else {
      const loserUid = winnerUid === table.a ? table.b : table.a;
      bump(deltas, winnerUid, { wins: 1, points: 1 });
      bump(deltas, loserUid, { losses: 1 });
      settled = { ...table, result: winnerUid === table.a ? 'a' : 'b', winnerUid, loserUid, finishedAt };
    }
    const tables = round.tables.map((t) => (t.table === tableNo ? settled : t));
    // A table the players left before the engine finished is abandoned, not scored: the event takes
    // the host's result and both players are freed for the next round.
    if (table.matchId && liveMatch && (liveMatch.status === 'open' || liveMatch.status === 'active')) {
      tx.update(matchRef(table.matchId), {
        status: 'abandoned',
        official: false,
        result: null,
        summary: { ...liveMatch.summary, toMove: null },
        deadline: null,
        completedAt: now(),
        updatedAt: now(),
      });
      for (const player of [playerA, playerB]) if (player.data.activeMatchId === table.matchId) tx.update(player.ref, { activeMatchId: null, updatedAt: now() });
    }
    const settledRound: TournamentRoundDoc = { ...round, tables };
    if (!isRoundComplete(settledRound)) {
      writeEntryDeltas(tx, entries, deltas);
      tx.update(roundDocument, { tables, status: 'running' });
      tx.update(document, { updatedAt: now() });
      return;
    }
    tx.update(roundDocument, { tables, status: 'complete' });
    if (!swiss) {
      // Elimination: the round's winners, in table order, meet in the next round; the final ends it.
      const winners = roundWinnerUids(tables);
      if (winners.length <= 1) {
        writeEntryDeltas(tx, entries, deltas);
        tx.update(document, { status: 'complete', winnerUid: winners[0] ?? null, completedAt: now(), updatedAt: now() });
        return;
      }
      const nextN = roundN + 1;
      const nextTables = elimNextTables(tables, finishedAt);
      creditByes(nextTables, deltas);
      tx.set(roundRef(id, nextN), newRound(nextN, nextTables, requireRoundScenario(tournament, nextN), finishedAt, tournament.roundMinutes));
      writeEntryDeltas(tx, entries, deltas);
      tx.update(document, { currentRound: nextN, updatedAt: now() });
      return;
    }
    // Swiss: the standings, this round's results included, decide the next pairings or the champion.
    const standingEntries: SwissEntry[] = [...entries.values()]
      .filter((entry) => !entry.data.withdrawn)
      .map(({ data }) => {
        const delta = deltas.get(data.uid);
        return {
          uid: data.uid,
          seed: data.seed,
          wins: (data.wins ?? 0) + (delta?.wins ?? 0),
          losses: (data.losses ?? 0) + (delta?.losses ?? 0),
          draws: (data.draws ?? 0) + (delta?.draws ?? 0),
          points: pointsOf(data) + (delta?.points ?? 0),
        };
      });
    const standings = swissStandings(standingEntries, [...playedRounds, settledRound]);
    if (roundN >= roundsOf(tournament)) {
      // The last round: the top of the standings takes the event.
      const champion = [...standings].sort(compareStanding)[0]?.uid ?? null;
      writeEntryDeltas(tx, entries, deltas);
      tx.update(document, { status: 'complete', winnerUid: champion, completedAt: now(), updatedAt: now() });
      return;
    }
    const nextN = roundN + 1;
    const nextTables = swissNextTables(standings, finishedAt);
    creditByes(nextTables, deltas);
    tx.set(roundRef(id, nextN), newRound(nextN, nextTables, requireRoundScenario(tournament, nextN), finishedAt, tournament.roundMinutes));
    writeEntryDeltas(tx, entries, deltas);
    tx.update(document, { currentRound: nextN, updatedAt: now() });
  });
  return { resolved: true as const };
});

/**
 * Change how long a round stays open: the round in progress is measured from its own opening time,
 * so its closing time moves at once; rounds not laid out yet take the length when they open. A
 * value outside the supported span is clamped into it rather than refused.
 */
export const setTournamentRoundMinutes = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  const asked = req.data?.roundMinutes;
  if (typeof asked !== 'number' || !Number.isFinite(asked)) throw new HttpsError('invalid-argument', bi('roundMinutes must be a number.'));
  const roundMinutes = clampRoundMinutes(asked);
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = requireHost((await tx.get(document)).data(), uid);
    const roundDocument = tournament.currentRound >= 1 ? roundRef(id, tournament.currentRound) : null;
    const round = roundDocument ? (await tx.get(roundDocument)).data() : undefined;
    tx.update(document, { roundMinutes, updatedAt: now() });
    // The round in progress is measured from its own opening time, so its closing time moves at
    // once; a round that is not open yet (no closing time) takes the length when it is created.
    if (roundDocument && round?.opensAt && round.closesAt) {
      tx.update(roundDocument, { closesAt: Timestamp.fromMillis((round.opensAt as Timestamp).toMillis() + roundMinutes * 60_000) });
    }
  });
  return { roundMinutes };
});

/**
 * Call the event off before it finishes. Matches already opened are ordinary online matches and are
 * left to end (or be conceded) on their own: the event stops, the games do not.
 */
export const cancelTournament = onCall(async (req) => {
  const { uid } = requireMember(req);
  const id = requireString(req.data?.tournamentId, 'tournamentId');
  await db.runTransaction(async (tx) => {
    const document = tournamentRef(id);
    const tournament = requireHost((await tx.get(document)).data(), uid);
    if (tournament.status === 'cancelled') return; // idempotent
    if (tournament.status === 'complete') throw new HttpsError('failed-precondition', bi('That tournament is already over.'));
    tx.update(document, { status: 'cancelled', updatedAt: now() });
  });
  return { cancelled: true as const };
});
