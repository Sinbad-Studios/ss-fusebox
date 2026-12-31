import { HZ, HOLD, MAX_JUMPERS, MISSIONS, act, blitz, coolant, createState, deadlock, mission, panels, rescue, snapshot, solution, step } from './circuit.js';
import { icon, illustration, token, wordmark } from './art.js';
import { Panel } from './panel.js';
import { Effects } from './effects.js';
import { CREDITS, DEFAULT_VOLUME, Music, cue } from './music.js';
import { AD_SECONDS, FILL_MODES, MockAds } from './ads.js';
import { FRAMES, LESSONS, allowed, isTarget, openFrame, placeCard, ventFrame } from './tutorial.js';

const key = 'fusebox.v1';
const fresh = () => ({ credits: 0, next: 1, tips: true, tutorialCompleted: false, muted: false, music: DEFAULT_VOLUME, daily: {}, upgrades: {} });
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Number.isSafeInteger(saved?.next) && saved.next >= 1 && Number.isFinite(saved.credits)) {
      const music = Number.isFinite(saved.music) ? Math.min(1, Math.max(0, saved.music)) : DEFAULT_VOLUME;
      // Players from before the tutorial who cleared a mission don't need it.
      return { ...fresh(), tutorialCompleted: saved.next > 1, ...saved, music };
    }
  } catch { /* Private storage can be unavailable. */ }
  return fresh();
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(profile)); } catch { /* Continue with the in-memory profile. */ }
}
const pad = n => String(n).padStart(2, '0');
function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const $ = id => document.getElementById(id);
const sheet = $('sheet'), field = $('board');
const panel = new Panel($('grid'));
const upgrades = {
  cutters: ['cut', 'Precision cutters', '+1 snip on every board.', 150],
  gold: ['pin', 'Gold-plated leads', 'Lower jumper resistance from 0.50 to 0.35 Ω.', 220],
  lens: ['eye', 'Thermal lens', 'Show live current on every feeder.', 300],
};
const btn = (action, text, type = '', disabled = false) => `<button data-do="${action}" class="${type}"${disabled ? ' disabled' : ''}>${text}</button>`;
const tool = (action, glyph, title) => `<button data-do="${action}" class="tool" aria-label="${title}" title="${title}">${icon(glyph)}</button>`;
const balance = () => `<span class="money">${token} ${profile.credits.toLocaleString('en-US')}</span>`;
const sound = () => tool('mute', profile.muted ? 'mute' : 'sound', profile.muted ? 'Unmute' : 'Mute');
const clock = ticks => `${pad(Math.floor(Math.ceil(ticks / HZ) / 60))}:${pad(Math.ceil(ticks / HZ) % 60)}`;
let profile, fx, music, report, run, s, mode, hand, selectedPin, keyboardVent, coach, hint, message;
let time = 0, last, acc = 0, frame, countdown = 0;
// ads: the rewarded-ad provider. ad: the ad on screen. rescueFrom: the board
// just before the loss, for the second chance.
let ads, ad = null, rescueFrom = null;
// lesson: the tutorial card on screen, { i, frame, done, nudge }, or null.
let lesson = null;
const FAIL_DELAY = 800; // ms of blackout feedback before the Retry sheet

// Music follows the game mode: the menu track on the main menu, the board
// track (ducked while paused or on a result) everywhere else.
const soundtrack = () => music.set(...cue(mode, sheet.open));
function dialog(title, html, back = 'resume', eyebrow = 'FuseBox') {
  cancelGesture();
  fx.load(0);
  sheet.innerHTML = `<header><div><small>${eyebrow}</small><h2 id="dialog-title">${title}</h2></div>
    ${back ? tool(back, 'close', 'Close') : ''}</header><div class="body">${html}</div>`;
  sheet.dataset.back = back;
  if (!sheet.open) sheet.showModal();
  soundtrack();
}
function resume() {
  sheet.close(); last = null;
  if (mode === 'menu') home();
  else if (mode === 'active') fx.load(s.flow.total);
  soundtrack();
}
function home() {
  endLesson();
  mode = 'menu';
  run = s = null; fx.load(0);
  $('game').hidden = true; $('menu').hidden = false; sheet.close();
  const board = mission(profile.next);
  $('menu').innerHTML = `<div class="art">${illustration}</div>
    <header>${balance()}<div class="right">${sound()}${tool('settings', 'gear', 'Settings')}</div></header>
    <div class="brand">${wordmark}<div class="strap"><i></i>Power the city<i></i></div></div>
    <div class="launch">
      <small class="city">${board.chapter}</small>
      ${btn('play', `${icon('play', 27)}<span>Mission ${pad(profile.next)}<b>${board.title}</b></span>${icon('next', 24)}`, 'start')}
      ${btn('daily', `${icon('daily', 30)}<span>Daily Blitz<b>3 boards · 90 seconds</b></span><span class="best">${icon('trophy', 17)}${profile.daily[localDay()] || 0}</span>`, 'blitz')}
      <div class="split three">${btn('levels', `${icon('levels', 20)} Missions`)}${btn('kit', `${icon('toolkit', 21)} Toolkit`)}${btn('tutorial', `${icon('info', 20)} Tutorial`)}</div>
      ${btn('credits', 'Music: Kevin MacLeod (incompetech.com)', 'text credit')}
    </div>`;
  soundtrack();
}
function settings() {
  const paused = mode !== 'menu';
  dialog(paused ? 'Paused' : 'Settings', `${paused ? btn('resume', `${icon('play')} Resume`, 'primary') : ''}
    ${btn('help', `${icon('info')} How to play`)}
    ${btn('mute', `${icon(profile.muted ? 'mute' : 'sound')} Sound ${profile.muted ? 'off' : 'on'}`)}
    <label class="volume"><span>Music volume<output id="music-level">${Math.round(profile.music * 100)}%</output></span>
      <input type="range" id="music" min="0" max="100" step="5" value="${Math.round(profile.music * 100)}"${profile.muted ? ' disabled' : ''}></label>
    ${paused ? btn('restart', `${icon('retry')} Restart ${run.daily ? 'Blitz' : 'mission'}`) + btn('home', `${icon('home')} Main menu`) :
      btn('tutorial', `${icon('play')} Replay tutorial`) + btn('tips', `Coach marks ${profile.tips ? 'on' : 'off'}`)}
    ${btn('credits', `${icon('info')} Music credits`)}
    <div class="line"><span class="quiet">Saves on this device</span>${btn('debug', 'Debug', 'text')}</div>`);
}
// Attribution as Kevin MacLeod requests it for CC BY 4.0, plus the change made.
function credits(back) {
  dialog('Music credits', `${CREDITS.map(c => `<div class="box"><small>${c.where}</small><p>${c.lines.join('<br>')}</p></div>`).join('')}
    <p class="quiet">Both tracks are trimmed of leading and trailing silence and re-encoded at 96 kbps.</p>
    ${btn(back, 'Back', 'primary')}`, back, 'Soundtrack');
}
function help() {
  dialog('How to play', `<p>Power every district at its target current for <b>1.5 seconds</b>. The bright number shows delivery, the arrow shows the order. Get within 0.04 A of each target.</p>
    <h3>Read the grid</h3><p>Each numbered row shares the supply on the left. Follow its bright letter to the matching district. More parallel routes feed more power. Higher Ω means less flow.</p>
    <p><b>Tap</b> a cable with scissors to snip it. Orange switches select between two routes. Striped coils have a fixed weight.</p>
    <p><b>Drag</b> a gold + contact to a − contact, even in a different row. Tap a connected pin to take the jumper back. Up to two at once.</p>
    <p><b>Hold</b> a blue fan until its ring drains. Disconnecting a full bank adds 55% stress and heats nearby cables. Red express lanes cost half the remaining time to snip.</p>
    <p>Blue relays flip every 4 seconds. Diodes pass current only in the arrow direction.</p>
    <h3>Avoid a blackout</h3><p>Excess delivery fills a district’s red overload meter. A burnt cable adds 25% stress. The grid goes dark if either meter fills or time runs out.</p>
    <p>A snip or burnout that leaves no way to balance every district ends the round at once. Retry is always free; one second chance per board is available after a mock ad.</p>
    ${btn('resume', 'Got it', 'primary')}`, 'settings');
}
function kit() {
  dialog('Toolkit', `<div class="line">Circuit Credits ${balance()}</div>` + Object.entries(upgrades).map(([id, [glyph, title, desc, cost]]) =>
    `<div class="box"><h3>${icon(glyph)} ${title}</h3><p>${desc}</p>
    ${btn(`buy:${id}`, profile.upgrades[id] ? `${icon('check')} Equipped` : `Upgrade ${token} ${cost}`, '', profile.upgrades[id] || profile.credits < cost)}</div>`).join(''));
}
function levels(page = Math.floor((profile.next - 1) / 15)) {
  const first = page * 15 + 1;
  const cells = Array.from({ length: 15 }, (_, i) => {
    const n = first + i;
    return btn(`mission:${n}`, `${pad(n)}${n > profile.next ? icon('lock', 12) : ''}`, n < profile.next ? 'completed' : n === profile.next ? 'primary' : '', n > profile.next);
  });
  dialog('Missions', `<div class="line">${tool(`page:${page - 1}`, 'back', 'Earlier missions')}<h3>${MISSIONS[first - 1]?.chapter || 'Endless Grid'}</h3>${tool(`page:${page + 1}`, 'next', 'Later missions')}</div>
    <div class="levels">${cells.join('')}</div><p>${profile.next - 1} completed · clear each board to unlock the next.</p>`);
  sheet.querySelector('[aria-label="Earlier missions"]').disabled = !page;
  sheet.querySelector('[aria-label="Later missions"]').disabled = first + 15 > Math.max(profile.next, MISSIONS.length);
}

function debug() {
  dialog('Debug', `<label>Mission number<input type="number" id="jump" value="${s?.board.number || profile.next}" min="1" step="1" inputmode="numeric"></label>
    ${btn('try', 'Jump to mission', 'primary')}${btn('answer', 'Show solution', '', !s)}
    ${btn('fill', `Rewarded ads: ${FILL_MODES[ads.mode]}`)}
    <div class="line">${balance()}${btn('grant', '+1,000 credits')}</div>${btn('reset', 'Reset save', 'danger')}
    <p>Jumps and assisted rounds are practice only. ${s ? '' : 'Open Debug during play for the live solution.'}</p>`, 'settings', 'Tester tools');
}
function practice() {
  if (run) { run.trial = true; $('context').textContent = 'Practice'; }
}
function answer() {
  practice();
  const moves = solution(s);
  const stepName = m => {
    if (m.kind === 'jump') return `Link +${m.from + 1} to −${m.to + 1}`;
    if (m.kind === 'unplug') return `Lift lead +${m.from + 1}`;
    if (m.kind === 'wait') return s.board.lines.some(r => r.kind === 'relay') ? 'Wait for a matching relay phase and hold.' : 'Hold balanced for 1.5 seconds.';
    return `${{ snip: 'Snip', flip: 'Flip', vent: 'Hold fan on' }[m.kind]} row ${m.row + 1}`;
  };
  dialog('Grid solution', `${moves ? `<ol>${moves.map(m => `<li>${stepName(m)}</li>`).join('')}</ol>` : '<p>No timed route found from here. Restart to try a fresh board.</p>'}
    ${btn(moves ? 'resume' : 'restart', moves ? 'Resume practice' : 'Restart', 'primary')}`, 'resume', 'Practice · no progress');
}

// Guided tutorial. Every card rebuilds its own board, so Back is always safe
// and nothing here is timed, scored or reported.
function tutorial(i = 0) {
  const frame = FRAMES[i];
  if (sheet.open) sheet.close();
  cancelGesture();
  ad = null; rescueFrom = null; coach = 0; hint = ''; message = null; last = null;
  lesson = { i, frame, done: false, nudge: '' };
  run = { number: 0, trial: true, daily: false, index: 0, boards: [], sprayed: false, rescue: false };
  s = openFrame(i);
  mode = 'tutorial';
  $('menu').hidden = true; $('game').hidden = false;
  for (const id of ['hud', 'hint', 'tools']) $(id).inert = true;
  $('hud').innerHTML = `${tool('settings', 'pause', 'Pause')}<div class="name"><small id="context">Training</small><strong>Clock paused</strong></div><time id="clock"></time>${sound()}`;
  panel.reset(s); controls(); toolbar(); update(); soundtrack();
  fx.load(s.flow.total);
  $('coach').hidden = false;
  card();
}
function card() {
  const { i, frame: f, done, nudge } = lesson, waiting = (f.do || f.hold) && !done;
  const next = f.last ? btn('lesson-end', `Start mission ${pad(profile.next)} ${icon('next')}`, 'primary')
    : btn('lesson-next', waiting ? f.verb || 'Watch…' : `Next ${icon('next')}`, 'primary', waiting);
  $('coach-card').innerHTML = `<div class="line"><h3>${done ? icon('check') : `<small>${f.lesson}/${LESSONS}</small>`}${f.title}</h3>${f.last ? '' : btn('lesson-skip', 'Skip tutorial', 'text')}</div><p>${done ? f.done : f.text}</p>${nudge && !done ? `<p class="nudge">${nudge}</p>` : ''}
    <div class="coach-row">${i ? btn('lesson-back', `${icon('back')} Back`) : ''}${next}</div>`;
  spotlight();
}
function spotlight() {
  if (!lesson || !panel.w) return;
  const at = lesson.done && lesson.frame.do ? { all: true } : lesson.frame.at, room = $('game').getBoundingClientRect();
  let hole = null;
  if (at.el) {
    const r = $(at.el).getBoundingClientRect();
    hole = { x: r.left - room.left - 4, y: r.top - room.top - 6, w: r.width + 8, h: r.height + 12 };
  } else if (hole = panel.area(at)) {
    const r = field.getBoundingClientRect();
    hole.x += r.left - room.left; hole.y += r.top - room.top;
  }
  const ring = $('coach-hole');
  ring.classList.toggle('none', !hole);
  Object.assign(ring.style, hole ? { left: `${hole.x}px`, top: `${hole.y}px`, width: `${hole.w}px`, height: `${hole.h}px` }
    : { left: '50%', top: '50%', width: '0', height: '0' });
  const box = $('coach-card');
  box.style.top = `${placeCard(hole, box.offsetHeight, room.height)}px`;
}
function taught() {
  if (!lesson || lesson.done) return;
  cancelGesture();
  lesson.done = true;
  controls(); toolbar(); update(); card();
  fx.load(s.flow.total);
}
function endLesson() {
  if (!lesson) return;
  lesson = null;
  $('coach').hidden = true;
  for (const id of ['hud', 'hint', 'tools']) $(id).inert = false;
}
function finishTutorial(play) {
  endLesson();
  profile.tutorialCompleted = true; save();
  if (play) start(profile.next); else home();
}
// The tutorial's clock: only the taught vent and the final hold move.
function animateLesson(dt) {
  time += dt;
  const { frame: f, done } = lesson;
  if (!done && hand?.kind === 'vent') {
    hand.age += dt;
    if (hand.age >= .13) s.vent = hand.row;
  }
  if (!done && s.vent >= 0 && ventFrame(s, s.vent, dt)) { fx.play('flip'); taught(); }
  if (f.hold && !done) {
    s.hold = Math.min(HOLD, s.hold + dt * HZ);
    update();
    if (s.hold >= HOLD) taught();
  }
  if (lesson) panel.render(time, Math.min(.1, dt), { drag: hand, coach: lesson.done ? 0 : f.coach, intro: 0 });
}

// Retry also lands here: a new run rebuilds every board from its definition
// (no cuts, flips or leads; full snips, banks and clock; zero heat, stress
// and overload; currents re-solved).
function start(number, trial = false, daily = false) {
  const date = localDay();
  endLesson();
  ad = null; rescueFrom = null;
  run = { number, trial, daily, date, index: 0, boards: daily ? blitz(date) : panels(number), sprayed: false };
  if (!trial && !daily) report(number);
  enter(daily ? 90 * HZ : undefined);
}
function enter(ticks) {
  sheet.close(); $('menu').hidden = true; $('game').hidden = false;
  const b = run.boards[run.index];
  s = createState(b, { ...profile.upgrades, ticks });
  const layered = !run.daily && run.boards.length > 1;
  if (layered && run.index) {
    s.snips = 0;
    s.stress = run.stress;
    field.animate?.([{ transform: 'perspective(550px) rotateX(-80deg)', opacity: .1 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'ease-out' });
  }
  coach = !run.daily && !run.trial && profile.tips && b.number <= 3 ? b.number : 0;
  hint = ''; message = null;
  run.rescue = !run.daily; // one second chance per board, none in the Blitz
  mode = 'opening'; last = null; acc = 0; countdown = .8;
  soundtrack();
  $('hud').innerHTML = `${tool('settings', 'pause', 'Pause')}
    <div class="name"><small id="context">${run.trial ? 'Practice' : run.daily ? `Blitz · ${run.index + 1}/3` : `Mission ${pad(b.number)}`}${layered ? ` · ${run.index + 1}/2` : ''}</small>
    <strong>${b.title}</strong></div><time id="clock"></time>${sound()}`;
  panel.reset(s); controls(); toolbar(); update();
  panel.render(time, 0, { intro: countdown });
}
function controls() {
  if (!s) return;
  const names = { flip: 'Switch', snip: 'Snip', pin: 'Pin', vent: 'Vent' };
  $('pads').innerHTML = panel.spots.map((p, i) => `<button data-pad="${i}" aria-label="${names[p.kind]} ${p.side || ''} row ${p.row + 1}" ${s.cut[p.row] || lesson && (lesson.done || !isTarget(lesson.frame, p)) ? 'disabled' : ''} style="left:${p.x}px;top:${p.y}px"></button>`).join('');
}
function toolbar() {
  $('tools').innerHTML = `<div>${icon('cut')}<span><small>Snips</small>${s.snips}</span></div>
    <div>${icon('pin')}<span><small>Leads</small>${MAX_JUMPERS - s.jumps.length}</span></div>
    ${run.daily ? `<div>${icon('daily')}<span><small>Blitz</small>${run.index + 1}/3</span></div>` :
    btn('cool', `${icon('snow')}<span>${run.sprayed ? 'Used' : 'Coolant'}<small>${run.sprayed ? 'Spray' : '+15s · mock ad'}</small></span>`, 'cool', run.sprayed)}`;
}
function notify(text) {
  if (lesson) { lesson.nudge = text; if (!lesson.done) card(); return; }
  message = { text, until: time + 2 }; update();
}
function update() {
  $('clock').textContent = clock(s.remaining);
  $('clock').classList.toggle('urgent', s.remaining <= 100);
  $('stress').textContent = `${Math.round(s.stress * 100)}%`;
  $('risk').value = s.stress;
  $('hold').textContent = `${(s.hold / HZ).toFixed(1)} / 1.5s`;
  $('good').value = s.hold / HOLD;
  const max = Math.max(...s.overload);
  const next = message && message.until > time ? message.text : s.hold ? 'All districts matched. Hold steady…' :
    coach ? `<span><small>Training ${coach}/3</small>${s.board.lesson}</span>${btn('skip', 'Skip', 'text')}` :
    max > .66 ? 'Overload! Bring the red district closer to its target.' :
    s.board.number > 3 && s.board.lesson || 'Match the bright readings to each target (→) for 1.5 seconds.';
  if (hint !== next) { $('hint').innerHTML = next; hint = next; }
}
function result() {
  const won = s.status === 'won';
  fx.load(0); cancelGesture();
  if (won && run.index + 1 < run.boards.length) {
    run.stress = s.stress;
    run.index++;
    enter(s.remaining);
    return;
  }
  if (won) return settle(true);
  // Every loss, auto-lose included: freeze the board (ticks only run in
  // 'opening' and 'active'), play the blackout, then open the Retry sheet.
  fx.play('blackout');
  $('cabinet').classList.remove('shock');
  void $('cabinet').offsetWidth;
  $('cabinet').classList.add('shock');
  mode = 'failing';
  soundtrack();
  const lost = s;
  setTimeout(() => { if (mode === 'failing' && s === lost) settle(false); }, FAIL_DELAY);
}
const causes = { snip: 'That snip left no way to balance every district.', burn: 'A burnt cable left no way to balance every district.' };
// Scores and reports a finished board once, then shows its sheet.
function settle(won) {
  mode = s.status;
  let reward = '';
  if (run.trial) reward = '<p>Practice complete</p>';
  else if (run.daily) {
    const cleared = run.index + Number(won);
    const points = cleared * 1000 + (won ? s.remaining : 0);
    const best = profile.daily[run.date] = Math.max(profile.daily[run.date] || 0, points);
    reward = `<p>${cleared} / 3 powered · ${points} points</p><h3>Local best: ${best}</h3>`;
    save();
  } else {
    report(run.number, won ? 'won' : 'game over');
    if (won) {
      const credits = profile.next === run.number ? 100 : 25;
      profile.next = Math.max(profile.next, run.number + 1);
      profile.credits += credits;
      save();
      reward = `<h3>${token} +${credits} Circuit Credits</h3>`;
    }
  }
  run.reward = reward;
  summary(won);
}
// Result sheet. A loss is the Retry sheet: free Retry, the rewarded second
// chance while it is available, and a note when an ad did not pay out.
function summary(won, note = '') {
  const second = !won && run.rescue && rescueFrom;
  const dead = s.reason === 'No winning path';
  const why = dead ? `<b>No winning path.</b> ${causes[s.cause] || ''}` : s.reason;
  const offer = dead && s.cause === 'snip' ? 'undo that snip, +15s' : 'rewind, cool cables, +15s';
  dialog(won ? run.daily ? 'Blitz complete!' : 'Grid online!' : 'Blackout', `<div class="result ${won ? 'win' : 'loss'}">${icon(won ? 'bolt' : 'retry', 58)}</div>
    <p>${won ? `${clock(s.remaining)} left · ${Math.round(s.stress * 100)}% stress` : why}</p>${run.reward}
    ${won && !run.daily ? btn('next', `Next mission ${pad(run.number + 1)} ${icon('next')}`, 'primary') : btn('restart', `${icon('retry')} Retry`, 'primary')}
    ${second ? btn('second', `${icon('play')}<span>Second chance<small>Watch ad · ${offer}</small></span>`, 'second') : ''}
    ${note ? `<p class="quiet" role="status">${note}</p>` : ''}
    ${btn('home', 'Main menu')}`, '', run.daily ? 'Daily Blitz' : `Mission ${pad(run.number)} · ${s.board.title}`);
}
// Rewarded-ad flow shared by Coolant and Second chance. Loading can fail or
// stall, and the player can skip; each outcome goes to `done`, which hands
// control back to the board or the Retry sheet, so nothing locks up.
function advert(title, text, done) {
  const shown = ad = { done, back: mode, left: AD_SECONDS, playing: false };
  mode = 'advert';
  dialog(title, `<p>${text}</p><p class="quiet" id="ad-status" role="status">Loading ad…</p>
    <progress max="${AD_SECONDS}" value="0" id="ad-progress"></progress>${btn('skip-ad', 'Skip · no reward', 'text')}`, '', 'Simulated reward');
  ads.load(title).then(state => {
    if (ad !== shown) return; // skipped or left while loading
    if (state !== 'ready') { endAd(state); return; }
    shown.playing = true;
    $('ad-status').textContent = 'Prototype placeholder ad';
  });
}
function endAd(outcome) {
  const shown = ad;
  if (!shown) return;
  ad = null;
  mode = shown.back;
  shown.done(outcome);
}
// Second chance: continue from just before the losing move or tick.
function revive() {
  s = rescue(rescueFrom);
  rescueFrom = null; run.rescue = false;
  sheet.close();
  mode = 'opening'; last = null; acc = 0; countdown = .8;
  panel.reset(s); controls(); toolbar();
  hint = ''; message = { text: 'Second chance · rewound, cables cooled, +15s', until: time + 2.5 };
  update(); soundtrack();
  panel.render(time, 0, { intro: countdown });
}
function processEvents() {
  for (const e of s.events) {
    if (e.type !== 'penalty') fx.play(e.type);
    if (e.type === 'burn' || e.type === 'surge') {
      panel.spark(e.row, 33); controls(); toolbar();
      notify(e.type === 'burn' ? 'Cable burnout · +25% stress' : 'Full bank surged · +55% stress');
    }
    if (e.type === 'penalty') notify('Express fare · time halved');
  }
  s.events.length = 0;
}

function command(action) {
  const [id, value] = action.split(':');
  switch (id) {
    case 'home': home(); break;
    case 'settings': if (mode !== 'failing') settings(); break;
    case 'resume': resume(); break;
    case 'help': help(); break;
    case 'credits': credits(sheet.open ? 'settings' : 'resume'); break;
    case 'mute':
      profile.muted = !profile.muted; save(); fx.mute(profile.muted); music.mute(profile.muted);
      for (const b of document.querySelectorAll('.tool[data-do="mute"]')) b.outerHTML = sound();
      if (sheet.open) settings(); else if (mode === 'active') fx.load(s.flow.total);
      break;
    case 'tips': profile.tips = !profile.tips; save(); settings(); break;
    case 'skip': profile.tips = false; coach = 0; save(); update(); break;
    case 'play': if (profile.tutorialCompleted) start(profile.next); else tutorial(); break;
    case 'tutorial': if (mode === 'menu') tutorial(); break;
    case 'lesson-next': if (lesson) tutorial(Math.min(lesson.i + 1, FRAMES.length - 1)); break;
    case 'lesson-back': if (lesson) tutorial(Math.max(lesson.i - 1, 0)); break;
    case 'lesson-skip': finishTutorial(false); break;
    case 'lesson-end': finishTutorial(true); break;
    case 'daily': start(1, false, true); break;
    case 'levels': levels(); break;
    case 'page': levels(+value); break;
    case 'mission': if (+value <= profile.next) start(+value); break;
    case 'next': start(run.number + 1, run.trial); break;
    case 'restart': start(run.number, run.trial, run.daily); break;
    case 'kit': kit(); break;
    case 'buy': {
      const cost = upgrades[value][3];
      if (!profile.upgrades[value] && profile.credits >= cost) {
        profile.credits -= cost; profile.upgrades[value] = true; save(); kit();
      }
      break;
    }
    case 'cool':
      if (run.daily || run.sprayed || mode !== 'active') return;
      advert('Coolant Spray', 'Reset cable heat and add 15 seconds.', outcome => {
        if (outcome === 'rewarded') { coolant(s); run.sprayed = true; }
        resume(); toolbar();
        notify(outcome === 'rewarded' ? 'Cables cooled · +15s' : outcome === 'skipped' ? 'Ad skipped · coolant still available' : 'Ad unavailable · coolant still available');
      });
      break;
    // Ad trigger on the Retry sheet: a rewarded second chance.
    case 'second':
      if (mode !== 'blackout' || !run?.rescue || !rescueFrom) return;
      advert('Second chance', 'Go back to just before the blackout with cool cables, empty overload meters and 15 more seconds.', outcome => {
        if (outcome === 'rewarded') revive();
        else summary(false, outcome === 'skipped' ? 'Ad skipped. Retry is still free.' : 'Ad unavailable. Retry is still free.');
      });
      break;
    case 'skip-ad': endAd('skipped'); break;
    case 'fill': {
      const order = Object.keys(FILL_MODES);
      ads.mode = order[(order.indexOf(ads.mode) + 1) % order.length];
      debug();
      break;
    }
    case 'debug': debug(); break;
    case 'try': {
      const n = Number($('jump').value);
      if (Number.isSafeInteger(n) && n >= 1) start(n, true);
      else { $('jump').setCustomValidity('Enter a whole mission number above zero.'); $('jump').reportValidity(); }
      break;
    }
    case 'answer': answer(); break;
    case 'grant': profile.credits += 1000; save(); debug(); break;
    case 'reset': dialog('Reset progress?', `<p>Erase mission progress, upgrades, credits and local Blitz scores on this device?</p>${btn('wipe', 'Reset save', 'danger')}${btn('debug', 'Cancel')}`, 'debug'); break;
    case 'wipe': profile = fresh(); fx.mute(false); music.mute(false); music.volume(profile.music); save(); home(); break;
  }
}

function move(m) {
  if (lesson) {
    if (lesson.done || !allowed(lesson.frame, m)) return;
    if (m.kind === 'vent') { s.vent = m.row; return; }
    if (!act(s, m)) return;
    s.events.length = 0;
    fx.play(m.kind);
    if (m.kind === 'snip') panel.spark(m.row);
    if (m.kind === 'flip') panel.anim[m.row] = .05;
    return taught();
  }
  const before = snapshot(s);
  if (!act(s, m)) {
    if (m.kind === 'snip') notify('No snips left. Pause to retry.');
    else if (m.kind === 'jump') notify('Use two open gold contacts. Tap a used pin to reclaim a lead.');
    return;
  }
  if (m.kind === 'vent') return;
  coach = 0; message = null;
  fx.play(m.kind);
  if (m.kind === 'snip') { panel.spark(m.row); controls(); }
  if (m.kind === 'flip') panel.anim[m.row] = .05;
  // Unwinnable-state check after a player move: a wrong snip that strands
  // the board loses at once instead of waiting for the clock.
  deadlock(s, m.kind);
  processEvents(); toolbar(); update();
  if (s.status !== 'active') { rescueFrom = before; result(); }
}
function connect(a, b) {
  if (a.side === b.side) { notify('Connect a + to a − contact.'); return; }
  const [from, to] = a.side === 'from' ? [a.row, b.row] : [b.row, a.row];
  move({ kind: 'jump', from, to });
}
function tap(p, keyboard = false) {
  if (p.kind !== 'pin') return move(p);
  const lead = s.jumps.find(j => j[p.side] === p.row);
  if (lead) move({ kind: 'unplug', from: lead.from });
  else if (keyboard && selectedPin) { connect(selectedPin, p); selectedPin = null; }
  else if (keyboard) { selectedPin = p; notify('Select the opposite contact.'); }
  else notify('Drag between a gold + and − contact.');
}
function point(e) {
  const r = field.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function cancelGesture() {
  if (s) s.vent = -1;
  hand = selectedPin = keyboardVent = null;
}
// The board takes input in play, and in the tutorial only on the lit control.
const open = p => mode === 'active' || Boolean(lesson && !lesson.done && p && isTarget(lesson.frame, p));
function pointers() {
  field.addEventListener('pointerdown', e => {
    if (hand || e.button !== 0 || sheet.open) return;
    const at = point(e), p = (mode === 'active' || lesson) && panel.hit(at);
    if (!p || !open(p)) return;
    e.preventDefault();
    field.setPointerCapture(e.pointerId);
    hand = { ...p, id: e.pointerId, at, start: at, age: 0, moved: false };
  });
  field.addEventListener('pointermove', e => {
    if (hand?.id !== e.pointerId) return;
    hand.at = point(e);
    if (Math.hypot(hand.start.x - hand.at.x, hand.start.y - hand.at.y) > 10) hand.moved = true;
    if (hand.kind === 'vent' && panel.hit(hand.at)?.kind !== 'vent') cancelGesture();
  });
  field.addEventListener('pointerup', e => {
    if (hand?.id !== e.pointerId) return;
    const p = hand, pos = point(e), target = panel.hit(pos);
    const moved = p.moved || Math.hypot(pos.x - p.start.x, pos.y - p.start.y) > 10;
    cancelGesture();
    if (p.kind === 'vent' || !target) return;
    if (moved && p.kind === 'pin' && target.kind === 'pin') connect(p, target);
    else if (!moved && p.row === target.row && p.kind === target.kind) tap(p);
  });
  for (const event of ['pointercancel', 'lostpointercapture']) field.addEventListener(event, e => {
    if (hand?.id === e.pointerId) cancelGesture();
  });
  field.addEventListener('keydown', e => {
    if (!['Enter', ' '].includes(e.key) || e.repeat) return;
    const p = panel.spots[e.target.dataset.pad];
    if (!open(p)) return;
    if (p?.kind === 'vent') { e.preventDefault(); keyboardVent = p; move(p); }
  });
  field.addEventListener('keyup', () => { if (keyboardVent) cancelGesture(); });
  field.addEventListener('click', e => {
    const p = panel.spots[e.target.dataset.pad];
    if (open(p) && !e.detail && p && p.kind !== 'vent') tap(p, true);
  });
}

function animate(now) {
  frame = requestAnimationFrame(animate);
  const dt = last == null ? 0 : (now - last) / 1000;
  last = now;
  // The placeholder ad plays only while the tab is visible, like a real one.
  if (mode === 'advert') {
    if (ad?.playing) {
      ad.left -= dt;
      $('ad-progress').value = AD_SECONDS - Math.max(0, ad.left);
      if (ad.left <= 0) endAd('rewarded');
    }
    return;
  }
  if (lesson) { animateLesson(Math.min(dt, .1)); return; }
  if (sheet.open || !s || !['opening', 'active'].includes(mode)) return;
  time += dt;
  if (mode === 'opening') {
    countdown -= dt;
    if (countdown <= 0) { mode = 'active'; fx.load(s.flow.total); }
  } else {
    if (hand?.kind === 'vent') {
      hand.age += dt;
      if (hand.age >= .13 && s.vent !== hand.row) move(hand);
    }
    acc += dt;
    while (acc >= 1 / HZ) {
      acc -= 1 / HZ;
      const before = snapshot(s), cuts = s.cut.filter(Boolean).length;
      step(s);
      // Unwinnable-state check after a burnout, which cuts a cable too.
      if (s.cut.filter(Boolean).length > cuts) deadlock(s, 'burn');
      processEvents(); update();
      fx.load(s.flow.total);
      if (s.status !== 'active') { rescueFrom = before; result(); return; }
    }
  }
  panel.render(time, Math.min(.1, dt), { drag: hand, coach, lens: profile.upgrades.lens, intro: countdown });
}

export function mount(progress) {
  report = progress; profile = load(); fx = new Effects(profile.muted); ads = new MockAds();
  music = new Music({ muted: profile.muted, volume: profile.music,
    onChange: now => { $('cabinet').dataset.music = now ? `${now.channel}${now.level < 1 ? ' ducked' : ''}` : 'off'; } });
  home(); pointers();
  // First visit: straight into the tutorial. Returning players get the menu.
  if (!profile.tutorialCompleted) tutorial();
  // Browsers only start audio from a gesture; the first tap or key unlocks both.
  const unlock = () => { fx.unlock(); music.unlock(); };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('input', e => {
    if (e.target.id !== 'music') return;
    profile.music = +e.target.value / 100;
    music.volume(profile.music);
    $('music-level').textContent = `${e.target.value}%`;
  });
  document.addEventListener('change', e => { if (e.target.id === 'music') save(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled) command(b.dataset.do);
  });
  sheet.addEventListener('cancel', e => { e.preventDefault(); if (sheet.dataset.back) command(sheet.dataset.back); });
  new ResizeObserver(() => { if (s && field.clientWidth) { cancelGesture(); panel.resize(); controls(); spotlight(); } }).observe(field);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame); last = null; cancelGesture(); fx.load(0); music.hide(document.hidden);
    document.body.classList.toggle('hidden-tab', document.hidden);
    if (!document.hidden) {
      if (mode === 'active' && !sheet.open) fx.load(s.flow.total);
      frame = requestAnimationFrame(animate);
    }
  });
  if (!document.hidden) frame = requestAnimationFrame(animate);
}
