// @vitest-environment jsdom
// (jsdom: importing the module pulls in `useMayReadCard`'s `useAuth`, i.e. the Firebase client,
//  which needs a browser `location` at import time.)
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { UserDoc } from '@asl/platform';
import {
  FREE_PRODUCTS,
  IN_SEASON_DAYS,
  accountClassOf,
  isInSeason,
  mayReadCard,
  nameLooksLikeTest,
  scenarioMonthDay,
  useMayReadCard,
} from '../src/auth/entitlements';

/** Only the permission fields matter here; a full UserDoc is Firebase's business. */
const profile = (fields: Partial<Pick<UserDoc, 'email' | 'displayName' | 'accountClass' | 'entitlements'>>): UserDoc => fields as UserDoc;

const TODAY = new Date(2026, 10, 28); // 28 November 2026
const testAccount = profile({ email: 'xian-test1@example.com', displayName: 'xian-test1' });
const player = profile({ email: 'rout@example.com', displayName: 'rout' });

describe('FREE_PRODUCTS', () => {
  it('is the owner-decided free set', () => {
    expect([...FREE_PRODUCTS].sort()).toEqual(['demo', 'gen', 'lma', 'sk-dl']);
  });
});

describe('account class', () => {
  it('treats an account whose name contains "test" as a test account', () => {
    expect(nameLooksLikeTest(profile({ email: 'xian-test1@example.com' }))).toBe(true);
    expect(nameLooksLikeTest(profile({ email: 'test2@example.com' }))).toBe(true);
    expect(nameLooksLikeTest(profile({ email: 'rout@example.com' }))).toBe(false);
  });

  it('uses the stored class when there is one, else the name', () => {
    expect(accountClassOf(profile({ email: 'rout@example.com', accountClass: 'test' }))).toBe('test');
    expect(accountClassOf(profile({ email: 'xian-test1@example.com', accountClass: 'player' }))).toBe('player');
    expect(accountClassOf(profile({ email: 'xian-test1@example.com' }))).toBe('test');
  });
});

describe('scenario card dates', () => {
  it('reads the day and month out of the card dateline, ignoring the year', () => {
    expect(scenarioMonthDay({ date: '7 June 1944' })).toEqual({ month: 6, day: 7 });
    expect(scenarioMonthDay({ date: '26 September 1942' })).toEqual({ month: 9, day: 26 });
    expect(scenarioMonthDay({ date: 'June 7, 1944' })).toEqual({ month: 6, day: 7 });
    expect(scenarioMonthDay({ date: 'June 1944' })).toEqual({ month: 6, day: 1 });
    expect(scenarioMonthDay({ month: 11 })).toEqual({ month: 11, day: 1 });
    expect(scenarioMonthDay({})).toBeUndefined();
  });

  it('is in season when the month/day is within 30 days of today', () => {
    expect(IN_SEASON_DAYS).toBe(30);
    expect(isInSeason({ date: '20 November 1944' }, TODAY)).toBe(true);
    expect(isInSeason({ date: '28 December 1943' }, TODAY)).toBe(true); // exactly 30 days later
    expect(isInSeason({ date: '29 December 1944' }, TODAY)).toBe(false); // 31 days later
    expect(isInSeason({ date: '29 October 1944' }, TODAY)).toBe(true); // exactly 30 days earlier
    expect(isInSeason({ date: '28 October 1944' }, TODAY)).toBe(false);
    expect(isInSeason({ date: '20 June 1944' }, TODAY)).toBe(false);
  });

  it('wraps around New Year', () => {
    const january = new Date(2026, 0, 10);
    expect(isInSeason({ date: '25 December 1944' }, january)).toBe(true);
    expect(isInSeason({ date: '20 November 1944' }, january)).toBe(false);
  });
});

describe('mayReadCard: free products or no product', () => {
  it('reads every free product, whatever the account class', () => {
    for (const id of FREE_PRODUCTS) {
      expect(mayReadCard(id, null)).toBe(true);
      expect(mayReadCard({ product: id, date: '7 June 1944' }, testAccount)).toBe(true);
      expect(mayReadCard({ product: id }, player)).toBe(true);
    }
  });

  it('reads a card that names no product (we cannot gate what we cannot name)', () => {
    expect(mayReadCard(undefined, null)).toBe(true);
    expect(mayReadCard({}, testAccount)).toBe(true);
  });
});

describe('mayReadCard: paid products', () => {
  it('a missing profile reads nothing paid (signed out, loading, or a failed profile read)', () => {
    expect(mayReadCard('sk1', null)).toBe(false);
    expect(mayReadCard({ product: 'sk1', date: '7 June 1944' }, undefined, TODAY)).toBe(false);
  });

  it('a test account reads a paid card only while its card date is in season', () => {
    expect(mayReadCard({ product: 'sk1', date: '20 November 1944' }, testAccount, TODAY)).toBe(true);
    expect(mayReadCard({ product: 'sk1', date: '28 December 1943' }, testAccount, TODAY)).toBe(true);
    expect(mayReadCard({ product: 'sk1', date: '29 December 1944' }, testAccount, TODAY)).toBe(false);
    expect(mayReadCard({ product: 'bv', date: '7 June 1944' }, testAccount, TODAY)).toBe(false);
    // No dateline at all: nothing to judge the season by, so the card stays hidden from a test account.
    expect(mayReadCard({ product: 'sk-ops' }, testAccount, TODAY)).toBe(false);
    expect(mayReadCard('sk-ops', testAccount, TODAY)).toBe(false);
  });

  it('a player account reads every paid card for now', () => {
    expect(mayReadCard('sk1', player)).toBe(true);
    expect(mayReadCard({ product: 'bv', date: '7 June 1944' }, player, TODAY)).toBe(true);
  });

  it('an older record with no accountClass is classified by its name', () => {
    expect(mayReadCard({ product: 'sk1', date: '7 June 1944' }, profile({ email: 'xian-test1@example.com' }), TODAY)).toBe(false);
    expect(mayReadCard('sk1', profile({ email: 'rout@example.com' }))).toBe(true);
  });
});

describe('useMayReadCard', () => {
  const Probe = ({ product, date }: { product: string; date?: string }) =>
    createElement('span', null, useMayReadCard({ product, date }) ? 'read' : 'locked');

  it('is closed while there is no member profile (loading, signed out, or no provider)', () => {
    expect(renderToStaticMarkup(createElement(Probe, { product: 'sk1', date: '20 November 1944' }))).toBe('<span>locked</span>');
    // The free products do not wait for the account.
    expect(renderToStaticMarkup(createElement(Probe, { product: 'demo' }))).toBe('<span>read</span>');
  });
});
