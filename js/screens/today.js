import { esc, icon, title, primary, secondary, attrs, durationText, exercisesText } from '../ui.js';
import { dayMonth, weekday, WEEKDAYS, shortDate } from '../dates.js';
import { activeProgram, entriesOn, viewSession, itemDone, duration, entryPlan, nextPlanned } from '../model.js';
import { hasPet, petFigure, petAdd } from '../pets.js';
import { phrase } from '../fun.js';
import { exerciseCards, readOnlyCards, noteCard, workoutLabel } from './workout.js';

export function pickEntry(s, day, ui) {
  const list = entriesOn(s, day);
  return list.find((e) => e.id === ui.entry) || list.find((e) => !s.sessions[e.id]?.finishedAt) || list[0] || null;
}

export function openIndex(x, ui) {
  if (ui.open?.id === x.id) return ui.open.i;
  return x.items.findIndex((i) => !itemDone(i));
}

/** Список тренировок программы, чтобы провести любую в выбранный день. */
export function chooser(s, date, today) {
  const p = activeProgram(s);
  if (!p) return '';
  return `<div class="stack-8">${p.workouts.map((w, i) => {
    const next = nextPlanned(s, today, w.id);
    return `<button class="glass pick" ${attrs('pick-workout', { w: w.id, date })}><span class="num">${i + 1}</span>
      <span class="ex-text"><b>${esc(w.name || `Тренировка ${i + 1}`)}</b><small>${exercisesText(w.items.length)}${next ? ` · в плане ${shortDate(next.date, today)}` : ''}</small></span></button>`;
  }).join('')}</div>`;
}

/** Лист «Какая сегодня тренировка?» */
export function switcher(s, today, e) {
  const started = !!s.sessions[e.id];
  return `<h2>Какая сегодня тренировка?</h2>
    <p>${started ? 'Эта уже начата. Её записи сохранятся, а выбранная встанет рядом.' : e.slotDate ? 'Выбранная встанет на сегодня, а эта — на её день.' : 'Выбранная встанет вместо этой.'}</p>
    ${activeProgram(s).workouts.map((w, i) => {
    const now = w.id === e.workoutId;
    const next = nextPlanned(s, today, w.id);
    return `<button class="pick" aria-pressed="${now}" ${attrs('close', { value: w.id })}><span class="num">${i + 1}</span>
      <span class="ex-text"><b>${esc(w.name || `Тренировка ${i + 1}`)}</b><small>${exercisesText(w.items.length)}${now ? ' · стоит сейчас' : next ? ` · в плане ${shortDate(next.date, today)}` : ''}</small></span></button>`;
  }).join('')}`;
}

export function todayScreen({ s, ui, today, day }) {
  const pet = hasPet(s.meta.main.pet) ? petFigure(s.meta.main.pet) : '';
  const date = dayMonth(day);
  const dow = WEEKDAYS[weekday(day)];
  const bubble = (mood) => `<button class="bubble" ${attrs('say')} aria-label="Зверёк говорит: ${esc(phrase(s.meta.main.pet, mood, day, ui.say))}. Другая фраза">${esc(phrase(s.meta.main.pet, mood, day, ui.say))}</button>`;
  const head = (mood) => `<header class="today-head">${title(date, dow, Math.max(date.length, dow.length) > (pet ? 9 : 10) ? 'long' : '')}${pet ? bubble(mood) : petAdd()}</header>`;
  const cardCls = `glass card ${pet ? 'with-pet' : ''}`;
  const p = activeProgram(s);
  const list = entriesOn(s, day);
  const e = pickEntry(s, day, ui);

  if (!e) {
    if (!p) {
      return `${head('go')}<section class="${cardCls}">${pet}<h2>Программы пока нет</h2><p class="muted">Вставь сообщение тренера, и тренировки появятся здесь и в календаре.</p></section>
        ${primary('Вставить программу', 'go', { to: '#/program/paste' }, 'paste')}${secondary('Создать вручную', 'manual')}`;
    }
    const noDays = !s.meta.main.gymDays.some(Boolean);
    return `${head(noDays ? 'go' : 'rest')}<section class="${cardCls}">${pet}<h2>${noDays ? 'Дни в зале не выбраны' : 'День отдыха'}</h2>
      <p class="muted">${noDays ? 'Отметь их, и тренировки сами встанут в календарь.' : 'Если всё-таки идёшь в зал, выбери тренировку.'}</p></section>
      ${noDays ? primary('Выбрать дни', 'go', { to: '#/program' }) : ''}
      ${p.workouts.length ? `<h2 class="sub">Провести сегодня</h2>${chooser(s, day, today)}` : ''}`;
  }

  const x = viewSession(s, e);
  const total = x.items.length;
  const done = x.items.filter(itemDone).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const time = durationText(duration(x));
  const tabs = list.length > 1 ? `<div class="pills">${list.map((o) => `<button class="pill" aria-pressed="${o.id === e.id}" ${attrs('pick-entry', { id: o.id })}>${esc(workoutLabel(s.sessions[o.id] || entryPlan(s, o)))}</button>`).join('')}</div>` : '';

  const canSwitch = !x.finishedAt && p?.id === e.programId && p.workouts.length > 1;
  const card = `<section class="${cardCls}">
    <div class="line top"><div>${canSwitch ? `<button class="over switch" ${attrs('switch', { id: e.id })} aria-label="Тренировка № ${x.no}. Выбрать другую">Тренировка № ${x.no}${icon('down', 15)}</button>` : `<span class="over">Тренировка № ${x.no}</span>`}${x.name ? `<h2>${esc(x.name)}</h2>` : ''}</div>${time ? `<span class="badge">${time}</span>` : ''}</div>
    <div><div class="line small"><span>${done} из ${total} ${total % 10 === 1 && total % 100 !== 11 ? 'упражнения' : 'упражнений'}</span><b>${pct}%</b></div>
    <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Выполнено"><i style="width:${pct}%"></i></div></div>${pet}
  </section>`;

  if (x.finishedAt) {
    return `${head('done')}${card}${tabs}<h2 class="sub">Тренировка завершена</h2>${readOnlyCards(x.items, true)}
      ${primary('Исправить результаты', 'go', { to: `#/today/edit/${e.id}` }, 'pencil')}
      ${done < total ? secondary('Продолжить тренировку', 'resume', { id: e.id }) : ''}`;
  }
  if (!total) {
    return `${head('go')}${card}${tabs}<p class="muted pad">В этой тренировке пока нет упражнений.</p>${primary('Добавить упражнения', 'go', { to: `#/program/w/${e.workoutId}/edit` })}`;
  }
  return `${head('go')}${card}${tabs}${noteCard(x.note)}
    <div class="line pad"><h2 class="sub">Упражнения</h2><span class="muted">${done}/${total}</span></div>
    ${exerciseCards(x, openIndex(x, ui))}
    ${primary('Завершить тренировку', 'finish', { id: e.id })}`;
}
