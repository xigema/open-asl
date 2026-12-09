// The corner square of a game against the computer: its look says whose move it is — the bot's
// mascot waves you on once the board waits on you, and strains over the position while it thinks.
// It carries no words on the board, and it must never take a click from the board under it.
// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BotMascot, type BotMascotState } from '../src/match/BotMascot';

const render = (state: BotMascotState) => {
  const host = document.createElement('div');
  // React's static renderer puts <link rel="preload"> ahead of the markup for the two images.
  host.innerHTML = renderToStaticMarkup(createElement(BotMascot, { state }));
  return host.querySelector('.bot-mascot') as HTMLElement;
};

describe('the bot mascot in the corner', () => {
  it('waits on the player with a wave, and no words on the board', () => {
    const el = render('yours');
    expect(el.className).toBe('bot-mascot yours');
    expect(el.getAttribute('aria-label')).toBe('Your move');
    expect(el.getAttribute('title')).toBe('Your move');
    expect(el.querySelector('img.watching')?.getAttribute('src')).toBe('/mascot/fish-waiting.webp');
    expect(el.textContent).toBe('');
  });

  it('thinks over the position with the strained face and the three dots', () => {
    const el = render('thinking');
    expect(el.className).toBe('bot-mascot thinking');
    expect(el.getAttribute('aria-label')).toBe('The bot is thinking');
    expect(el.querySelector('img.thinking')?.getAttribute('src')).toBe('/mascot/fish-thinking.webp');
    expect(el.querySelectorAll('.bot-mascot-dots i')).toHaveLength(3);
  });

  it('tells a restart from a real failure', () => {
    expect(render('reconnecting').getAttribute('aria-label')).toBe('The bot is reconnecting');
    expect(render('stalled').getAttribute('aria-label')).toBe('The bot could not move');
    // Every state is its own look: one class each, so the stylesheet can switch art on it.
    const looks = new Set((['thinking', 'yours', 'reconnecting', 'stalled'] as const).map((s) => render(s).className));
    expect(looks.size).toBe(4);
  });

  it('is a status for a screen reader, and never takes a click from the board', () => {
    const el = render('thinking');
    expect(el.getAttribute('role')).toBe('status');
    expect(el.getAttribute('aria-live')).toBe('polite');
    // The square floats over the bottom-left of the board: a click there belongs to the hex under it.
    const file = ['src/styles.css', 'apps/web/src/styles.css'].map((p) => resolve(process.cwd(), p)).find(existsSync);
    const css = file ? readFileSync(file, 'utf8') : '';
    const rule = (selector: string) => css.match(new RegExp(`\\${selector} \\{[^}]*\\}`))?.[0] ?? '';
    expect(rule('.bot-mascot')).toMatch(/pointer-events:\s*none/);
  });

  it('sits in the board pane, not fixed to the window: a phone puts the orders panel under the board', () => {
    const file = ['src/styles.css', 'apps/web/src/styles.css'].map((p) => resolve(process.cwd(), p)).find(existsSync);
    const css = file ? readFileSync(file, 'utf8') : '';
    const rule = (selector: string) => css.match(new RegExp(`\\${selector} \\{[^}]*\\}`))?.[0] ?? '';
    // Fixed to the window it would sit over that panel; the absolute corner slot keeps it on the board.
    expect(rule('.board-corner')).toMatch(/position:\s*absolute/);
    expect(rule('.bot-mascot')).not.toMatch(/position:\s*fixed/);
  });
});
