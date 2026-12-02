import { esc, title, primary, secondary, back, icon, attrs, exercisesText, plural } from '../ui.js';
import { WEEKDAYS, WEEKDAYS_SHORT, MONTHS, parts } from '../dates.js';
import { activeProgram, planText, findExercise, isDone } from '../model.js';
import { itemIncomplete } from '../parser.js';
import { noteCard } from './workout.js';

export function archiveName(p) {
  const a = parts(p.startDate); const b = parts(p.archivedAt);
  if (a.y !== b.y) return `${MONTHS[a.m]} ${a.y} – ${MONTHS[b.m].toLowerCase()} ${b.y}`;
  return a.m === b.m ? `${MONTHS[a.m]} ${a.y}` : `${MONTHS[a.m]}–${MONTHS[b.m].toLowerCase()} ${a.y}`;
}

const workoutName = (w, i) => w.name || `Тренировка ${i + 1}`;

export function programScreen({ s }) {
  const p = activeProgram(s);
  const archive = Object.values(s.programs).filter((x) => x.status === 'archived').sort((a, b) => (a.archivedAt < b.archivedAt ? 1 : -1));
  return `${title('Программа')}
    <section class="glass days"><h2>Мои дни в зале</h2><div>${WEEKDAYS_SHORT.map((l, i) => {
    const on = s.meta.main.gymDays[i];
    return `<button class="${on ? 'on' : ''}" ${attrs('gym-day', { i })} aria-pressed="${on}" aria-label="${WEEKDAYS[i]}"><span>${l}</span>${icon('heart', 16, 1.8)}</button>`;
  }).join('')}</div></section>
    ${p ? `<div class="stack-8">${p.workouts.map((w, i) => `<div class="glass wk">
      <a href="#/program/w/${w.id}"><span class="num">${i + 1}</span><span class="ex-text"><b>${esc(workoutName(w, i))}</b><small>${exercisesText(w.items.length)}</small></span></a>
      <a class="edit" href="#/program/w/${w.id}/edit" aria-label="Редактировать: ${esc(workoutName(w, i))}">${icon('pencil', 16, 1.9)}</a></div>`).join('')}
      <button class="add-row" ${attrs('add-workout')}>+ Добавить тренировку</button></div>` : ''}
    ${primary('Вставить программу', 'go', { to: '#/program/paste' }, 'paste')}
    ${secondary('Создать вручную', 'manual')}
    ${archive.length ? `<div class="stack-8"><h3 class="pad">Архив</h3>${archive.map((a) => {
    const n = Object.values(s.sessions).filter((x) => x.programId === a.id && isDone(x)).length;
    return `<a class="glass-soft arch" href="#/program/archive/${a.id}"><b>${archiveName(a)}</b><small>${plural(n, 'тренировка', 'тренировки', 'тренировок')}</small></a>`;
  }).join('')}</div>` : ''}`;
}

const planCards = (s, items) => `<div class="stack-8">${items.map((x) => `<section class="glass card-sm"><div class="line"><b>${esc(s.exercises[x.exerciseId].name)}</b><b class="nowrap">${esc(planText(x))}</b></div>${x.note ? `<small class="muted">${esc(x.note)}</small>` : ''}</section>`).join('')}</div>`;

export function workoutScreen({ s }, w, i) {
  return `${back('Программа', '#/program')}
    <div class="wk-head"><span class="num big">${i + 1}</span><h1>${esc(workoutName(w, i))}</h1><a class="round-btn glass" href="#/program/w/${w.id}/edit" aria-label="Редактировать тренировку">${icon('pencil', 17, 1.9)}</a></div>
    <p class="muted pad">${exercisesText(w.items.length)}</p>${noteCard(w.note)}${planCards(s, w.items)}`;
}

export function archiveScreen({ s }, p) {
  return `${back('Программа', '#/program')}${title('Архив', archiveName(p), 'mid')}
    ${p.workouts.map((w, i) => `<h2 class="sub">${i + 1}. ${esc(workoutName(w, i))}</h2>${noteCard(w.note)}${planCards(s, w.items)}`).join('')}
    ${primary('Вернуть эту программу', 'revive', { id: p.id })}`;
}

export const namesList = (s) => `<datalist id="ex-names">${Object.values(s.exercises).map((e) => `<option value="${esc(e.name)}"></option>`).join('')}</datalist>`;

/** Поля одного упражнения. path — место в черновике, root — какой черновик. */
function itemFields(root, path, x, i, count) {
  const f = (key, cls, label, extra = '') => `<input class="field ${cls}" data-in="draft" data-root="${root}" data-path="${path}.${i}.${key}" value="${esc(x[key] ?? '')}" aria-label="${label}" placeholder="${label}" autocomplete="off" ${extra}>`;
  const d = { root, path, i };
  return `<div class="line">${f('name', 'wide', 'Название упражнения', 'list="ex-names"')}<button class="bare" ${attrs('item-del', d)} aria-label="Удалить упражнение">${icon('close', 16)}</button></div>
    <div class="scheme">${f('sets', '', 'Подходы', 'inputmode="numeric"')}<span>×</span>${f('reps', '', 'Повторы')}
    <button class="bare" ${attrs('item-up', d)} aria-label="Выше" ${i === 0 ? 'disabled' : ''}>${icon('up', 16)}</button><button class="bare" ${attrs('item-down', d)} aria-label="Ниже" ${i === count - 1 ? 'disabled' : ''}>${icon('down', 16)}</button></div>
    ${f('note', 'wide soft', 'Комментарий тренера')}`;
}

export function workoutEditScreen({ s, ui }, i, total) {
  const w = ui.wdraft;
  return `${back('Программа', '#/program')}
    <div class="wk-head"><span class="num big">${i + 1}</span><input class="field wide name" data-in="draft" data-root="wdraft" data-path="name" value="${esc(w.name)}" aria-label="Название тренировки" placeholder="Название тренировки" autocomplete="off"></div>
    ${namesList(s)}
    <div class="stack-8">${w.items.map((x, k) => `<section class="glass card-sm" data-k="${esc(x.k)}">${itemFields('wdraft', 'items', x, k, w.items.length)}</section>`).join('')}</div>
    ${secondary('+ Добавить упражнение', 'item-add', { root: 'wdraft', path: 'items' })}
    <label class="stack-8"><h3 class="pad">Заметка к тренировке</h3><textarea class="field area" rows="2" data-in="draft" data-root="wdraft" data-path="note" placeholder="Например: растяжка 10 минут">${esc(w.note)}</textarea></label>
    ${primary('Готово', 'workout-save', {}, 'check')}
    <div class="chips-row">
      <button class="chip-btn" ${attrs('workout-move', { by: -1 })} ${i === 0 ? 'disabled' : ''}>Раньше в круге</button>
      <button class="chip-btn" ${attrs('workout-move', { by: 1 })} ${i === total - 1 ? 'disabled' : ''}>Позже в круге</button>
      <button class="chip-btn" ${attrs('workout-copy')}>Дублировать</button>
      <button class="chip-btn" ${attrs('workout-del')}>Удалить тренировку</button>
    </div>`;
}

export function pasteScreen({ ui }) {
  return `${back('Программа', '#/program')}${title('Новая', 'программа', 'mid')}
    <label class="pad" for="paste">Вставь текст программы тренировок</label>
    <textarea id="paste" class="glass paste" data-in="paste" spellcheck="false">${esc(ui.paste)}</textarea>
    ${primary('Распознать', 'parse')}`;
}

function draftRow(s, w, t, x, i, open) {
  const key = `${t}.${i}`;
  const path = `workouts.${t}.items`;
  const bad = itemIncomplete(x);
  if (open === key) {
    return `<div class="dr open" data-k="o${esc(x.k)}">${itemFields('draft', path, x, i, w.items.length)}<button class="chip-btn solid" ${attrs('draft-open', { key: '' })}>Готово</button></div>`;
  }
  const known = !!findExercise(s, x.name);
  const missing = !x.sets && !x.reps ? 'Подходы и повторы не указаны' : !x.sets ? 'Подходы не указаны' : 'Повторы не указаны';
  const tag = bad ? 'уточнить' : known ? 'из базы' : 'новое';
  return `<button class="dr ${bad ? 'bad' : known ? '' : 'new'}" data-k="c${esc(x.k)}" ${attrs('draft-open', { key })}>
    <span class="line"><b>${esc(x.name || 'Без названия')}</b><b class="nowrap">${x.sets || '?'} × ${esc(x.reps || '?')}</b></span>
    <span class="line sm"><span>${esc([bad ? missing : '', x.note].filter(Boolean).join(' · '))}</span><b class="nowrap">${tag}</b></span></button>`;
}

export function reviewScreen({ s, ui }) {
  const d = ui.draft;
  const items = d.workouts.reduce((a, w) => a + w.items.length, 0);
  const manual = d.mode === 'manual';
  return `${manual ? back('Программа', '#/program') : back('Изменить текст', '#/program/paste')}
    ${manual ? title('Новая', 'программа', 'mid') : title('Проверь', 'программу', 'mid')}
    <p class="pad">${manual ? 'Добавь тренировки и упражнения.' : `Распознано: ${plural(d.workouts.length, 'тренировка', 'тренировки', 'тренировок')}, ${exercisesText(items)}. Нажми на строку, чтобы исправить.`}${activeProgram(s) ? ' Текущая программа уйдёт в архив, история сохранится.' : ''}</p>
    ${namesList(s)}
    ${d.workouts.map((w, t) => `<section class="glass draft" data-k="${esc(w.k)}">
      <div class="line"><span class="num">${t + 1}</span><input class="field wide name" data-in="draft" data-root="draft" data-path="workouts.${t}.name" value="${esc(w.name)}" aria-label="Название тренировки ${t + 1}" placeholder="Название тренировки" autocomplete="off">
      <button class="bare" ${attrs('draft-del-workout', { t })} aria-label="Удалить тренировку ${t + 1}">${icon('close', 16)}</button></div>
      ${w.items.map((x, i) => draftRow(s, w, t, x, i, ui.draftOpen)).join('')}
      ${w.unknown.map((u, k) => `<div class="unk" data-k="u${esc(u.k)}"><h3>НЕ РАСПОЗНАНО</h3><p>«${esc(u.text)}»</p><div class="chips-row">
        ${w.items.length ? `<button class="chip-btn solid" ${attrs('unk-note', { t, k })}>Сделать комментарием</button>` : ''}
        <button class="chip-btn" ${attrs('unk-item', { t, k })}>Сделать упражнением</button><button class="chip-btn" ${attrs('unk-drop', { t, k })}>Убрать</button></div></div>`).join('')}
      <button class="add-row" ${attrs('item-add', { root: 'draft', path: `workouts.${t}.items` })}>+ Добавить упражнение</button>
    </section>`).join('')}
    ${d.workouts.some((w) => w.unknown.length) ? '<p class="muted pad">Нераспознанное, которое останется, сохраню заметкой к тренировке.</p>' : ''}
    ${secondary('+ Добавить тренировку', 'draft-add-workout')}
    ${primary('Сохранить программу', 'draft-save', {}, 'check')}`;
}
