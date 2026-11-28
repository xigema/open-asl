/**
 * Chinese for the user-facing server text: emails, page meta, the AAR card and error messages.
 * Keyed by the exact English the server writes, so the call sites keep their English and wrap it in
 * `bi()` / `biT()` to show both. A string with no entry falls back to English alone, so a
 * half-translated server degrades gracefully. Deliberately independent of `apps/web`: the functions
 * package must not import from the web app.
 */
export const SERVER_ZH: Record<string, string> = {
  // ---- functions/src/aar.ts
  'No such report': '没有这份报告',
  'After action report · OpenASL-CN': '战后报告 · OpenASL-CN',
  'An OpenASL-CN after action report.': 'OpenASL-CN 的战后报告。',

  // ---- functions/src/aarCard.ts
  'A report needs two sides': '一份报告需要两方。',

  // ---- functions/src/accountEmails.ts (the two emails and the calls that send them)
  'Use this secure link to choose a new Open ASL password.':
    '用这个安全链接设置新的 OpenASL-CN 密码。',
  'Account security': '账号安全',
  'Reset your password': '重设密码',
  'Choose a new password': '设置新密码',
  'Confirm this email address to finish setting up your Open ASL account.':
    '确认这个邮箱地址，完成 OpenASL-CN 账号设置。',
  'Account verification': '账号验证',
  'Verify your email': '验证邮箱',
  'Verify email address': '验证邮箱地址',
  'Enter a valid email address.': '请输入有效的邮箱地址。',
  'Reset your Open ASL password': '重设你的 OpenASL-CN 密码',
  'The reset email could not be sent. Please try again.': '重置邮件发送失败，请重试。',
  'Sign in before requesting a verification email.': '先登录再请求验证邮件。',
  'Verify your Open ASL email': '验证你的 OpenASL-CN 邮箱',
  'The verification email could not be sent. Please try again.': '验证邮件发送失败，请重试。',

  // ---- functions/src/announcements.ts
  'Administrator access required.': '需要管理员权限。',
  'Choose a publication time.': '选择一个发布时间。',
  'Videos must use YouTube or Vimeo.': '视频只能使用 YouTube 或 Vimeo。',

  // ---- functions/src/chat.ts
  'Full ASL is not open yet.': '完整版 ASL 还没开放。',
  'Only the players can use match chat.': '只有对局双方能用对局聊天。',
  'Please rephrase that message.': '换个说法再发。',
  'Finish setting up your profile first.': '先完成档案设置。',
  'Slow down a little.': '慢一点。',
  'That message is gone.': '那条消息已经不在了。',

  // ---- functions/src/invites.ts
  'You cannot invite yourself.': '不能邀请自己。',
  'You already have an invite out to that player.': '你已经给那位玩家发过邀请了。',
  'Unknown response.': '无法识别的回复。',
  'No such invite.': '没有这份邀请。',
  'That invite has already been answered.': '那份邀请已经处理过了。',
  'Only the sender can cancel.': '只有发起者能取消。',
  'That invite is not for you.': '那份邀请不是给你的。',

  // ---- functions/src/lobbyListings.ts
  'Duration must be 1–12 hours in 30-minute steps.': '时长要在 1–12 小时之间，以 30 分钟为单位。',
  'Unknown timezone.': '无法识别的时区。',
  'Add 1–8 availability blocks.': '添加 1–8 个可玩时段。',
  'Each block must be in the future and end after it starts.':
    '每个时段都要在将来，且结束时间晚于开始时间。',
  'Finish setting up your public profile first.': '先完成公开档案设置。',
  'Choose a half-hour start time.': '开始时间只能选整点或半点。',
  'That listing is no longer open.': '这条约战帖已经关闭了。',
  'You cannot schedule your own listing.': '不能预约自己的约战帖。',
  'That time no longer fits the offered availability.': '那个时间已经不在对方给的可玩时段里。',
  'You already have a game during that time.': '那个时间你已经有对局了。',
  'No such listing.': '没有这条约战帖。',
  'That is not your game listing.': '那不是你的约战帖。',
  'That game is not scheduled.': '那场对局还没排定。',
  'You are not scheduled for that game.': '你没有被排进那场对局。',
  'The table opens 15 minutes before the scheduled start.': '桌子在预定开始前 15 分钟开放。',
  'One player is already in another live match.': '有一方正在另一场进行中的对局里。',

  // ---- functions/src/lobbyProfiles.ts
  'Use 3–24 letters, numbers, underscores or hyphens.': '用 3–24 个字母、数字、下划线或连字符。',
  'Choose another nickname.': '换一个昵称。',
  'No account profile.': '没有账号档案。',
  'Create your public profile first.': '先创建公开档案。',
  'That nickname is already in use.': '这个昵称已经有人用了。',
  'Nicknames can be changed once every 30 days.': '昵称每 30 天只能改一次。',

  // ---- functions/src/matches.ts
  'Unknown game mode.': '无法识别的对局模式。',
  'Online games are created with an open seat or through an invite.':
    '联网对局要用公开席位或邀请来创建。',
  'No such match.': '没有这场比赛。',
  'That seat is no longer open.': '那个座位已经不开放了。',
  'You cannot join your own match.': '不能加入自己的对局。',
  'Not your match.': '这不是你的对局。',
  'That game is already over.': '那场对局已经结束了。',
  'That match is already over.': '那场比赛已经结束了。',
  'Not your game.': '这不是你的对局。',
  'This game was recorded under an older ruleset.': '这场对局是按旧版规则记录的。',
  'The game is not over yet.': '对局还没结束。',

  // ---- functions/src/online.ts
  'This match was started under an older ruleset.': '这场比赛是按旧版规则开始的。',
  'Only online matches are played through the server.': '只有联网对局通过服务器进行。',
  'The other seat is still empty.': '另一个座位还空着。',
  'That match is over.': '那场比赛结束了。',
  'The game is over.': '对局结束。',
  'You are not seated at this table.': '你不在这一桌。',
  'It is not your decision.': '现在不该你决定。',
  'The clock has not run out.': '计时还没到。',
  'The position has moved on.': '局面已经变了。',
  'Only the waiting opponent can act on a lapsed clock.': '计时超时后，只有等待中的对手能操作。',
  'Only a first-fire call can be passed for the other side.': '只有先射判定可以替对方让过。',
  'Only your own last action can be taken back, before the other side has answered it.':
    '只能撤回你自己最后一步，而且要在对方回应之前。',
  'An undo is already waiting for an answer.': '已经有一个撤销请求在等回应。',
  'Your opponent refused to take this action back.': '对手不同意撤销这一步。',
  'That request has been withdrawn.': '那个请求已经撤回了。',
  'Your opponent answers your request.': '你的请求要由对手回应。',

  // ---- functions/src/profile.ts
  'This sign-in method has no email address.': '这种登录方式没有邮箱地址。',
  'Verify your email address first.': '先验证邮箱地址。',
  'This account has not been invited.': '这个账号还没有收到邀请。',

  // ---- functions/src/profileMeta.ts
  'Player profile · OpenASL-CN': '玩家档案 · OpenASL-CN',
  'OpenASL-CN player service record.': 'OpenASL-CN 玩家服役记录。',

  // ---- functions/src/signups.ts
  'That does not look like an email address.': '这不像是个邮箱地址。',
  'Pick news, beta testing, or both.': '选资讯、内测，或者都要。',

  // ---- functions/src/tournaments.ts
  'That tournament has no scenario for that round.': '那个赛事这一轮还没有剧本。',
  'No such tournament.': '没有这个赛事。',
  'Only the host can run that tournament.': '只有主办方能开始那个赛事。',
  'Give the tournament a name.': '给赛事起个名字。',
  'A tournament has 4 or 8 players.': '赛事是 4 人或 8 人制。',
  'Every round of a tournament must be played on the same ruleset.': '赛事每一轮都要用同一套规则。',
  'Registration for that tournament is closed.': '那个赛事已经截止报名。',
  'That tournament is full.': '那个赛事名额已满。',
  'You are already entered in that tournament.': '你已经报名那个赛事了。',
  'That tournament has already started.': '那个赛事已经开始了。',
  'A tournament needs at least two players.': '赛事至少要两名玩家。',
  'More players are entered than the field holds.': '报名人数超过了赛事容量。',
  'That tournament is not running.': '那个赛事不在进行中。',
  'No such round.': '没有这一轮。',
  'No such table.': '没有这一桌。',
  'That is not the round in progress.': '那不是当前进行的一轮。',
  'That table is already settled.': '那一桌已经判定过了。',
  'The winner must be one of the two players at that table.': '胜者必须是那一桌两位玩家之一。',
  'That tournament is already over.': '那个赛事已经结束了。',

  // ---- functions/src/lib/auth.ts, clock.ts, scenarios.ts, users.ts
  'Sign in first.': '先登录。',
  'Unknown pace.': '无法识别的节奏。',
  'Unknown scenario.': '无法识别的剧本。',
  'That scenario is not playable yet.': '这个剧本还不能玩。',
  'That scenario belongs to another ruleset.': '这个剧本属于另一套规则。',
  'Unknown side.': '无法识别的阵营。',
  'No such player.': '没有这个玩家。',
  'Finish your current match first.': '先打完当前对局。',
  'That player is already in a match.': '那位玩家已经在对局中。',

  // ---- functions/src/lib/outbox.ts (the scheduled-match emails: headings, eyebrows, buttons)
  'Your match is scheduled': '对局已排定',
  'Your match starts in 24 hours': '对局 24 小时后开始',
  'Your table opens in 30 minutes': '桌子 30 分钟后开放',
  'Your game post expired': '你的约战帖已过期',
  'Your match schedule changed': '对局时间有变',
  'Match scheduled': '对局排定',
  'Match reminder': '对局提醒',
  'Game post': '约战帖',
  'Open the Games desk': '打开对局台',
  'Post it again': '重新发布',

  // ---- functions/src/matches.ts (the newer errors)
  'A private game cannot have an open seat; challenge a player or post times instead.':
    '私密对局不能开空桌；改为挑战玩家或发布可玩时间。',
  'This match still plays under the current rules; concede it from the board instead.':
    '这场对局仍按当前规则进行，直接在棋盘上认输即可。',

  // ---- functions/src/online.ts (the newer errors)
  'The recording is being written; try again.': '对局记录正在写入，请重试。',
  'The position has moved on; your board is being refreshed.': '局面已经变了，你的棋盘正在刷新。',

  // ---- functions/src/tournaments.ts (withdrawals and byes)
  'The field is closed; you can no longer withdraw.': '报名已经关闭，不能再退赛。',
  'That table has a bye; there is nobody to play.': '那一桌轮空，没有对手可打。',
  'That table has a bye; it settles itself.': '那一桌轮空，会自动结算。',
  'An elimination table needs a winner; only a Swiss table can be drawn.':
    '单败淘汰桌必须分出胜负，只有瑞士轮可以平局。',
};

/** The same for interpolated strings: {0}, {1} stand for the template's own expressions. */
export const SERVER_TPL_ZH: Record<string, string> = {
  // ---- functions/src/aarCard.ts (share text appended to the report title)
  ' Casualties {0} CVP vs {1}. Dice {2} vs {3}.': ' 伤亡 {0} CVP 对 {1}。骰点 {2} 对 {3}。',

  // ---- functions/src/accountEmails.ts (the plain-text half of the two emails)
  'Hello {0},\n\nWe received a request to reset the password for your Open ASL account. Use the one-time link below to choose a new password.\n\nIf you did not request a reset, you can ignore this message; your password has not changed.':
    '你好，{0}：\n\n我们收到为你的 OpenASL-CN 账号重设密码的请求。用下面的一次性链接设置新密码。\n\n如果你没有请求重设，可以忽略这封邮件；密码没有变化。',
  'Hello {0},\n\nConfirm this address to finish setting up your Open ASL account.\n\nIf you did not create an account, you can safely ignore this message.':
    '你好，{0}：\n\n确认这个地址即可完成 OpenASL-CN 账号设置。\n\n如果你没有创建账号，可以直接忽略这封邮件。',

  // ---- functions/src/lib/email.ts (the plain-text footer round every email)
  'OPEN ASL\n\n{0}\n\n{1}\n\n{2}: {3}\n\nOpen ASL is an independent project and is not affiliated with or endorsed by Multi-Man Publishing.':
    'OpenASL-CN\n\n{0}\n\n{1}\n\n{2}: {3}\n\nOpenASL-CN 是独立项目，与 Multi-Man Publishing 无隶属关系，也未获其背书。',

  // ---- functions/src/lib/outbox.ts (the plain-text half of the scheduled-match emails)
  'Hello {0},\n\n{1} is scheduled for {2} UTC.\n\nThe Games desk displays the start in your local time. The table opens 15 minutes before the scheduled start.':
    '你好，{0}：\n\n{1} 已排定在 {2} UTC 开始。\n\n对局台会按你的本地时间显示开始时间。桌子在预定开始前 15 分钟开放。',
  'Nobody joined {0} before your times ran out.': '{0} 在你给出的时间结束前没有人加入。',
  'Hello {0},\n\nYour game post for {1} expired with no one joining it, so it has come off the board.\n\nTo try again, recreate the post with new times you can play: {2}':
    '你好，{0}：\n\n你为 {1} 发的约战帖已过期，没有人加入，已经从板上撤下。\n\n想再试一次，就用新的可玩时间重新发布：{2}',

  // ---- functions/src/lib/scenarios.ts, viewStore.ts
  'No balance option for {0}.': '{0} 没有可用的平衡选项。',
  'Match {0} has no seed': '对局 {0} 缺少随机种子。',

  // ---- functions/src/matches.ts, profileMeta.ts, tournaments.ts
  'The recorded game does not replay: {0}': '记录的对局无法复盘：{0}',
  "{0}'s ranked Advanced Squad Leader service record.":
    '{0} 的 Advanced Squad Leader 排位服役记录。',
  'Choose one scenario for each of the {0} rounds.': '请为 {0} 轮各选一个剧本。',

  // ---- the chrome around every email (functions/src/lib/email.ts)
  'If the button does not work, copy and paste this address:':
    '如果按钮无法使用，请复制粘贴这个地址：',
  'Open ASL is an independent project and is not affiliated with or endorsed by Multi-Man Publishing.':
    'OpenASL-CN 是独立项目，与 Multi-Man Publishing 无隶属关系，也未获其背书。',
};

/** The English with its Chinese after it ("No such report 没有这份报告"), English alone when unknown. */
export function bi(en: string): string {
  const zh = SERVER_ZH[en];
  return zh ? `${en} ${zh}` : en;
}

/** The Chinese alone, or null when the string has no translation yet (for a block that shows one language). */
export function zhOnly(en: string): string | null {
  return SERVER_ZH[en] ?? null;
}

function fill(s: string, args: (string | number)[]): string {
  return s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] === undefined || args[+i] === null ? m : String(args[+i])));
}

/** The Chinese alone for a template, or null when it has no translation yet. */
export function zhOnlyT(tpl: string, ...args: (string | number)[]): string | null {
  const zh = SERVER_TPL_ZH[tpl];
  return zh ? fill(zh, args) : null;
}

/** `bi` for a template: `biT('{0} MF left', 3)` renders "3 MF left 3 移动力剩余". */
export function biT(tpl: string, ...args: (string | number)[]): string {
  const zh = SERVER_TPL_ZH[tpl];
  const en = fill(tpl, args);
  return zh ? `${en} ${fill(zh, args)}` : en;
}

/** A Chinese block for an email body: its paragraphs as styled `<p>` cells, appended under the English. */
export function zhBlock(zh: string | null): string {
  if (!zh) return '';
  const paragraphs = zh
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;">${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<div style="margin-top:24px;padding-top:18px;border-top:1px solid #3e4634;">${paragraphs}</div>`;
}

