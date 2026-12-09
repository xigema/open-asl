/** Whether this build ships a computer opponent. */
export const COMPUTER_AVAILABLE: boolean = true;
/** The seat a computer opponent takes (its uid is not a user's). */
export const COMPUTER_UID = 'computer';

/**
 * One computer opponent this build can seat. Every bot is served by its own process behind the same
 * origin (its `endpoint`), so one bot being down never takes another with it; a match records the id of
 * the bot that played it, so the history can tell them apart after a deploy.
 */
export interface BotSpec {
  /** Stable id, written into the match document and every move's meta; never renamed. */
  id: string;
  /** What players call it (a proper noun: not translated). */
  name: string;
  /** Its HTTP prefix behind nginx: `/bot` or `/bot/<short>`. Never with a trailing slash. */
  endpoint: string;
  /** Scenarios it can play and the sides it can take there (a side id list, or `[]` for none). */
  playable: Record<string, string[]>;
  /** The label recorded before its service is asked (a fallback for `/v1/health`). */
  version: string;
  /** Shown as experimental: a bot still being tuned. */
  experimental?: boolean;
  /** Whether it takes new games at all; off hides it from the lobby but leaves its open games playable. */
  enabled?: boolean;
}

/**
 * The computer opponents this build ships, in the order the lobby lists them. Adding one means adding an
 * entry here, its service (same origin, its own port), and its `endpoint` in nginx — nothing else in the
 * product code names a bot.
 */
export const BOTS: readonly BotSpec[] = [
  {
    id: 'dafish',
    name: '大肥鱼bot',
    endpoint: '/bot',
    version: 'r15-20',
    // The six Starter Kit scenarios the bot learned: either side, the player takes the other.
    playable: {
      'sk-s1': ['am', 'ge'],
      'sk-s2': ['ru', 'ge'],
      'sk-s3': ['ge', 'am'],
      'sk-s4': ['am', 'ge'],
      'sk-s5': ['ge', 'am'],
      'sk-s6': ['ge', 'ru'],
    },
  },
];

/** The bot a match without one (or with a retired placeholder) is played by. */
export const DEFAULT_BOT_ID = 'dafish';

/** Ids that older match documents and cached clients wrote before bots were named. */
const LEGACY_BOT_IDS = new Set(['tactician']);

/** The bot with this id, if this build ships it. */
export const botById = (id?: string | null): BotSpec | undefined => (id ? BOTS.find((b) => b.id === id) : undefined);

/** The id a stored value stands for: a retired placeholder becomes the default bot, anything else is kept. */
export const resolveBotId = (raw?: string | null): string => {
  const id = (raw ?? '').trim();
  if (!id || LEGACY_BOT_IDS.has(id)) return DEFAULT_BOT_ID;
  return id;
};

/** The bot a match is shown as; an id this build does not ship (an old document) falls back to the default. */
export const botForMatch = (raw?: string | null): BotSpec => botById(resolveBotId(raw)) ?? botById(DEFAULT_BOT_ID)!;

/**
 * The bots a scenario can offer, each with the sides it takes there: the lobby's list. Disabled bots are
 * left out, so turning one off hides it without touching the ones already playing.
 */
export const botsFor = (scenarioId: string, bots: readonly BotSpec[] = BOTS): { bot: BotSpec; sides: string[] }[] =>
  bots.filter((b) => b.enabled !== false).flatMap((bot) => {
    const sides = bot.playable[scenarioId] ?? [];
    return sides.length ? [{ bot, sides }] : [];
  });

/** The sides `botId` can take in `scenarioId` (empty when it cannot play it). */
export const sidesFor = (scenarioId: string, botId?: string | null, bots: readonly BotSpec[] = BOTS): string[] =>
  (bots.find((b) => b.id === resolveBotId(botId))?.playable[scenarioId] ?? []);

/** Whether any enabled bot takes this scenario (the scenario explorer's "a bot can play it" filter). */
export const anyBotPlays = (scenarioId: string, bots: readonly BotSpec[] = BOTS): boolean => botsFor(scenarioId, bots).length > 0;

/** What is wrong with a bot table; empty when nothing is (run in a test, so a bad entry fails the build). */
export function botIssues(bots: readonly BotSpec[]): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  const names = new Map<string, string>();
  for (const bot of bots) {
    if (!/^[a-z][a-z0-9-]*$/.test(bot.id)) issues.push(`${bot.id}: an id is lower-case letters, digits and dashes, starting with a letter`);
    if (ids.has(bot.id)) issues.push(`${bot.id}: the id is used twice`);
    ids.add(bot.id);
    if (!bot.name.trim()) issues.push(`${bot.id}: no name`);
    const folded = bot.name.trim().toLowerCase();
    if (names.has(folded)) issues.push(`${bot.id}: the name "${bot.name}" is used by ${names.get(folded)}`);
    names.set(folded, bot.id);
    if (!bot.endpoint.startsWith('/')) issues.push(`${bot.id}: the endpoint must be a path beginning with "/"`);
    if (bot.endpoint.length > 1 && bot.endpoint.endsWith('/')) issues.push(`${bot.id}: the endpoint must not end with "/"`);
    if (bots.filter((b) => b.endpoint === bot.endpoint).length > 1) issues.push(`${bot.id}: the endpoint ${bot.endpoint} is used twice`);
    if (!bot.version.trim()) issues.push(`${bot.id}: no version label`);
    for (const [scenarioId, sides] of Object.entries(bot.playable)) {
      if (!sides.length) issues.push(`${bot.id}: ${scenarioId} lists no sides`);
      if (new Set(sides).size !== sides.length) issues.push(`${bot.id}: ${scenarioId} lists a side twice`);
    }
  }
  return issues;
}

/**
 * What players call the computer opponent: the default bot's name, for the few places that speak of the
 * opponent in general. A match's own bot name is its seat's `displayName`.
 */
export const COMPUTER_NAME = botById(DEFAULT_BOT_ID)!.name;

/** Scenarios any bot can play, and the sides they can take there (a union, for older callers). */
export const COMPUTER_OPPONENTS: Record<string, string[]> = (() => {
  const out: Record<string, Set<string>> = {};
  for (const bot of BOTS) {
    for (const [scenarioId, sides] of Object.entries(bot.playable)) {
      out[scenarioId] ??= new Set();
      for (const side of sides) out[scenarioId]!.add(side);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([scenarioId, sides]) => [scenarioId, [...sides]]));
})();
