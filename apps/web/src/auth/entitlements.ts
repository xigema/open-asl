import type { UserDoc } from '@asl/platform';
import { useAuth } from './AuthProvider';

/**
 * Scenario-card permissions, display layer only.
 *
 * The owner's policy (2026-11-26 / 11-28):
 * - An account whose **name contains "test"** is a **test account**. By default it may not read a
 *   paid module's card text (victory conditions, special rules, balance), so the UI shows
 *   "请以实体产品为准" instead.
 * - **In-season exception**: a scenario whose card date (month and day, the year ignored) lies
 *   within 30 days of today is open to test accounts as well: it can be played normally, victory
 *   conditions and the rest shown.
 * - Every other account is a **player account**, and for now sees every card.
 *
 * The account class is stored on the profile (`users/{uid}.accountClass`) by
 * `deploy/scripts/set-account-class.mjs`; a profile without one is classified by its name, so the
 * rule works before the script is ever run. Games are never blocked: the server does not check this.
 */

/** Products whose scenario cards are free: MMP's free downloads, our demo, and The General's scenarios. */
export const FREE_PRODUCTS: ReadonlySet<string> = new Set(['sk-dl', 'lma', 'demo', 'gen']);

/** How many days either side of today a scenario's card date counts as "in season". */
export const IN_SEASON_DAYS = 30;

/** The parts of a scenario the permission needs: its product and the card's dateline. */
export interface CardScenario {
  product?: string;
  /** The card's dateline, e.g. "7 June 1944" (or "June 1944"). */
  date?: string;
  /** Month number when there is no dateline (July = 7). */
  month?: number;
}

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const monthNumber = (name: string): number | undefined => {
  const i = MONTH_NAMES.indexOf(name.toLowerCase());
  return i < 0 ? undefined : i + 1;
};

/** The month and day a scenario's card is dated, the year ignored; undefined when it names neither. */
export function scenarioMonthDay(scenario: CardScenario | undefined): { month: number; day: number } | undefined {
  if (!scenario) return undefined;
  const date = scenario.date?.trim();
  if (date) {
    // "7 June 1944" / "7 June"; or the American style "June 7, 1944".
    let m = /^(\d{1,2})\s+([A-Za-z]+)/.exec(date);
    if (m) {
      const month = monthNumber(m[2]!);
      const day = Number(m[1]);
      if (month && day >= 1 && day <= 31) return { month, day };
    }
    m = /^([A-Za-z]+)\s+(\d{1,2})(?!\d)/.exec(date);
    if (m) {
      const month = monthNumber(m[1]!);
      const day = Number(m[2]);
      if (month && day >= 1 && day <= 31) return { month, day };
    }
    // "June 1944": the month is known, the day is not; the first of the month stands for it.
    const only = /^([A-Za-z]+)/.exec(date);
    const month = only ? monthNumber(only[1]!) : undefined;
    if (month) return { month, day: 1 };
  }
  if (typeof scenario.month === 'number' && scenario.month >= 1 && scenario.month <= 12) return { month: scenario.month, day: 1 };
  return undefined;
}

/** A month/day as a day number in a leap-free year (Jan 1 = 0, Dec 31 = 364). */
const dayOfYear = ({ month, day }: { month: number; day: number }): number => {
  const monthStarts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const monthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (monthStarts[month - 1] ?? 0) + Math.min(day, monthDays[month - 1] ?? 31) - 1;
};

/**
 * Whether a scenario's card date lies within `days` of `today`, comparing month and day only:
 * the year is ignored, so a 1944 scenario dated 7 June is "in season" on 7 June any year.
 */
export function isInSeason(scenario: CardScenario | undefined, today = new Date(), days = IN_SEASON_DAYS): boolean {
  const card = scenarioMonthDay(scenario);
  if (!card) return false;
  const now = { month: today.getMonth() + 1, day: today.getDate() };
  const diff = Math.abs(dayOfYear(card) - dayOfYear(now));
  const circular = Math.min(diff, 365 - diff);
  return circular <= days;
}

/** How the owner names a test account: the account name (email local part or display name) contains "test". */
export function nameLooksLikeTest(profile: Pick<UserDoc, 'email' | 'displayName'>): boolean {
  const local = (profile.email ?? '').split('@')[0] ?? '';
  return `${local} ${profile.displayName ?? ''}`.toLowerCase().includes('test');
}

/** The account's class: the stored one when set, else derived from the account name. */
export function accountClassOf(profile: Pick<UserDoc, 'email' | 'displayName' | 'accountClass'>): 'test' | 'player' {
  return profile.accountClass ?? (nameLooksLikeTest(profile) ? 'test' : 'player');
}

/**
 * Whether `profile` may read the card text of `scenario` (or of a bare product id, when the caller
 * has no dateline at hand). Free products and scenarios naming no product are always readable. A
 * missing profile (signed out, loading, failed read) reads nothing paid, so paid text never flashes
 * on screen. A player account reads everything for now; a test account reads paid cards only when
 * the card's month/day is within 30 days of today (the year ignored).
 */
export function mayReadCard(scenario: string | CardScenario | undefined, profile: UserDoc | null | undefined, today = new Date()): boolean {
  const info: CardScenario | undefined = typeof scenario === 'string' ? { product: scenario } : scenario;
  const product = info?.product;
  if (!product || FREE_PRODUCTS.has(product)) return true;
  if (!profile) return false;
  if (accountClassOf(profile) === 'player') return true;
  return isInSeason(info, today);
}

/**
 * `mayReadCard` for the signed-in user: only a loaded member profile counts. While the auth state
 * is loading, signed out, or in error, the answer is no (see the flash-of-paid-content note above).
 */
export function useMayReadCard(scenario: string | CardScenario | undefined): boolean {
  const auth = useAuth();
  return mayReadCard(scenario, auth.status === 'member' ? auth.profile : null);
}
