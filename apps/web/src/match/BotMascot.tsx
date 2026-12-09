/**
 * Whose move it is, in the corner of a game against the computer: one small square with the bot's
 * mascot, the 大肥鱼 (blue whale girl). Nothing is written on it — the pose says everything: she is
 * straining over the position while the bot thinks, and waving you on once the board waits on you.
 *
 * The square never takes a click (`pointer-events: none`), so the board under it stays playable; the
 * state reaches a screen reader through `role="status"`, and a mouse through the tooltip.
 *
 * The art is the community's Q-version 大肥鱼 stickers (see CREDITS.md): `art/mascot/fish-waiting.webp`
 * is an animated webp (a waving loop), `fish-thinking.webp` a still. Swapping a look is a file swap.
 */
export type BotMascotState = 'thinking' | 'yours' | 'reconnecting' | 'stalled';

const SAY: Record<BotMascotState, string> = {
  thinking: 'The bot is thinking',
  yours: 'Your move',
  reconnecting: 'The bot is reconnecting',
  stalled: 'The bot could not move',
};

export function BotMascot({ state }: { state: BotMascotState }) {
  const label = SAY[state];
  return (
    <div className={`bot-mascot ${state}`} role="status" aria-live="polite" aria-label={label} title={label} data-state={state}>
      <img className="bot-mascot-art thinking" src="/mascot/fish-thinking.webp" alt="" draggable={false} />
      <img className="bot-mascot-art watching" src="/mascot/fish-waiting.webp" alt="" draggable={false} />
      <span className="bot-mascot-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
