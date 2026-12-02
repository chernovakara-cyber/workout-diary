import { esc, title, primary, secondary, back, icon, attrs, durationText } from '../ui.js';
import { MONTHS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS_OF, parts, weekday, addDays, addMonths, monthStart, monthEnd, dayMonth, diffDays } from '../dates.js';
import { entriesOn, entryStatus, viewSession, duration, activeProgram } from '../model.js';
import { exerciseCards, readOnlyCards, noteCard, workoutLabel } from './workout.js';
import { openIndex, chooser } from './today.js';

const LABEL = { done: 'выполнена', planned: 'запланирована', missed: 'пропущена', rest: 'отдых' };

export function dayStatus(s, date, today) {
  const st = entriesOn(s, date).map((e) => entryStatus(s, e, today));
  return ['planned', 'done', 'missed'].find((k) => st.includes(k)) || 'rest';
}

/** Сетка месяца. Нужна и календарю, и выбору даты при переносе. */
export function monthGrid(s, month, today, cell) {
  const first = monthStart(month);
  const count = diffDays(first, monthEnd(month)) + 1;
  const cells = Array.from({ length: weekday(first) }, () => '<span></span>');
  for (let i = 0; i < count; i += 1) {
    const date = addDays(first, i);
    const st = dayStatus(s, date, today);
    const isToday = date === today;
    const mark = isToday ? { done: '✓', planned: '•' }[st] || '' : st === 'missed' ? '✕' : '';
    const label = `${dayMonth(date)}, ${LABEL[st]}${isToday ? ', сегодня' : ''}`;
    cells.push(cell(date, `day ${st} ${isToday ? 'today' : ''}`, label, `<span>${i + 1}</span><i>${mark}</i>`));
  }
  return `<div class="week">${WEEKDAYS_SHORT.map((d) => `<span>${d}</span>`).join('')}</div><div class="grid">${cells.join('')}</div>`;
}

export function calendarScreen({ s, ui, today }) {
  const { y, m } = parts(monthStart(ui.month));
  return `<div class="line bottom">${title(MONTHS[m], String(y))}
    <div class="row-6 arrows"><button class="round-btn glass" ${attrs('month', { to: addMonths(ui.month, -1) })} aria-label="Предыдущий месяц">${icon('left', 16, 2.4)}</button>
    <button class="round-btn dark" ${attrs('month', { to: addMonths(ui.month, 1) })} aria-label="Следующий месяц">${icon('right', 16, 2.4)}</button></div></div>
    <section class="glass cal">${monthGrid(s, ui.month, today, (date, cls, label, body) => `<a class="${cls}" href="#/calendar/${date}" aria-label="${label}">${body}</a>`)}</section>
    <div class="glass-soft legend"><span><i class="day done"></i>Выполнена</span><span><i class="day planned"></i>Запланирована</span><span><i class="day missed">✕</i>Пропущена</span><span><i class="day today"></i>Сегодня</span></div>`;
}

function entryBlock({ s, today, day }, e, date) {
  const x = viewSession(s, e);
  const st = entryStatus(s, e, today);
  const live = date === day && !x.finishedAt;
  const started = !!s.sessions[e.id];
  const time = durationText(duration(x));
  const sub = live ? (st === 'done' ? 'Сегодня · тренировка идёт' : 'Сегодня') : { done: 'Выполнена', planned: 'Запланирована', missed: 'Пропущена' }[st] + (st === 'done' && time ? ` · ${time}` : '');
  const move = { id: e.id };
  let buttons;
  if (live) buttons = primary(started ? 'Продолжить тренировку' : 'Начать тренировку', 'open-today', { id: e.id }) + (st === 'done' ? '' : secondary('Перенести на другой день', 'move', move));
  else if (st === 'done') buttons = primary('Исправить результаты', 'go', { to: `#/calendar/${date}/edit/${e.id}` }, 'pencil');
  else buttons = primary('Перенести на другой день', 'move', move) + (st === 'missed' ? secondary('Вписать результаты', 'go', { to: `#/calendar/${date}/edit/${e.id}` }) : '');
  if (!e.slotDate && !started) buttons += secondary('Убрать с этого дня', 'drop-extra', move);
  return `<section class="glass card-sm"><h2>${esc(workoutLabel(x))}</h2><span class="over">${sub}</span></section>
    ${noteCard(x.note)}${readOnlyCards(x.items, st === 'done')}${buttons}`;
}

export function dayScreen(ctx, date) {
  const { s, ui, today } = ctx;
  const list = entriesOn(s, date);
  const p = activeProgram(s);
  const head = `${back('Календарь', '#/calendar')}${title(dayMonth(date), WEEKDAYS[weekday(date)])}`;
  if (list.length) return head + list.map((e) => entryBlock(ctx, e, date)).join('');
  return `${head}<section class="glass card-sm"><h2>День отдыха</h2><span class="over">Тренировок нет</span></section>
    ${p && p.workouts.length ? (ui.addOn === date ? `<h2 class="sub">Какую тренировку добавить?</h2>${chooser(s, date, today)}` : secondary('Добавить тренировку', 'add-on', { date })) : ''}`;
}

export function editResultsScreen({ s, ui }, id, returnTo) {
  const x = viewSession(s, s.entries[id]);
  const { d, m } = parts(x.date);
  return `${back(returnTo === '#/today' ? 'Сегодня' : `${d} ${MONTHS_OF[m]}`, returnTo)}${title('Результаты', `${d} ${MONTHS_OF[m]}`, 'mid')}
    <p class="muted pad">${esc(workoutLabel(x))}. В прогресс идут только подходы с галочкой.</p>
    ${exerciseCards(x, openIndex(x, ui))}${primary('Готово', 'go', { to: returnTo }, 'check')}`;
}
