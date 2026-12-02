import * as M from './model.js';
import * as db from './db.js';
import { toKey, monthKey, isDateKey, addMonths, monthEnd, shortDate, parts, MONTHS } from './dates.js';
import { parseProgram, itemIncomplete } from './parser.js';
import { exportData, importData } from './backup.js';
import { trainedExercises } from './stats.js';
import { morph, esc, icon, attrs, ask, sheet, toast, plural } from './ui.js';
import { todayScreen, openIndex, switcher } from './screens/today.js';
import { calendarScreen, dayScreen, editResultsScreen, monthGrid } from './screens/calendar.js';
import * as P from './screens/program.js';
import { finishView } from './screens/finish.js';
import { petPicker } from './pets.js';
import { progressScreen } from './screens/progress.js';

const $ = (id) => document.getElementById(id);
const TABS = [['today', 'Сегодня', 'today'], ['program', 'Программа', 'paste'], ['calendar', 'Календарь', 'calendar'], ['progress', 'Прогресс', 'progress']];

let s;
let hasSafety = false;
let today = toKey(new Date());

// ---------- Состояние экрана. Черновики переживают закрытие приложения ----------
const UI_KEY = 'workout-diary-ui';
const ui = { open: null, entry: null, exercise: null, period: '3m', paste: '', draft: null, draftOpen: '', wdraft: null };
try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY))); } catch { /* начнём с чистого экрана */ }
Object.assign(ui, { month: monthKey(today), addOn: null, point: null, say: 0 });
function keepUi() {
  const { month, addOn, point, say, ...keep } = ui;
  try { localStorage.setItem(UI_KEY, JSON.stringify(keep)); } catch { /* это только удобство */ }
}

// ---------- Сохранение ----------
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('workout-diary') : null;
async function save() {
  if (!s.ops.size) return;
  try {
    await db.flush(s);
    channel?.postMessage('changed');
  } catch (e) {
    console.error(e);
    toast('Не удалось сохранить. Проверь память телефона', { label: 'Повторить', run: save, sticky: true });
  }
}
function commit() { save(); render(); }

// ---------- Показ ----------
const route = () => location.hash.replace(/^#\/?/, '').split('/');
const go = (to) => { if (location.hash === to) render(); else location.hash = to; };
const dayNow = () => M.trainingDay(s, today, Date.now());

function screen() {
  const r = route();
  const ctx = { s, ui, today, day: dayNow(), hasSafety };
  const p = M.activeProgram(s);
  if (r[0] === 'calendar') {
    if (isDateKey(r[1])) {
      if (r[2] === 'edit' && s.entries[r[3]]) return editResultsScreen(ctx, r[3], `#/calendar/${r[1]}`);
      return dayScreen(ctx, r[1]);
    }
    return calendarScreen(ctx);
  }
  if (r[0] === 'progress') return progressScreen(ctx);
  if (r[0] === 'program') {
    if (r[1] === 'paste') return P.pasteScreen(ctx);
    if (r[1] === 'review' && ui.draft) return P.reviewScreen(ctx);
    if (r[1] === 'archive' && s.programs[r[2]]?.status === 'archived') return P.archiveScreen(ctx, s.programs[r[2]]);
    if (r[1] === 'w' && p) {
      const i = p.workouts.findIndex((w) => w.id === r[2]);
      if (i >= 0 && r[3] === 'edit') { openWorkoutDraft(p, p.workouts[i]); return P.workoutEditScreen(ctx, i, p.workouts.length); }
      if (i >= 0) return P.workoutScreen(ctx, p.workouts[i], i);
    }
    return P.programScreen(ctx);
  }
  if (r[1] === 'edit' && s.entries[r[2]]) return editResultsScreen(ctx, r[2], '#/today');
  return todayScreen(ctx);
}

function render() {
  if (!s) return;
  const tab = TABS.some((t) => t[0] === route()[0]) ? route()[0] : 'today';
  morph($('screen'), screen());
  morph($('nav'), TABS.map(([k, l, ic]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}><span>${icon(ic, 20, 1.8)}</span>${l}</a>`).join(''));
  keepUi();
}

// ---------- Редактирование тренировки ----------
const strip = ({ name, note, items }) => JSON.stringify({ name, note, items });
function openWorkoutDraft(p, w) {
  if (ui.wdraft?.workoutId === w.id) return;
  const d = { programId: p.id, workoutId: w.id, name: w.name, note: w.note, items: w.items.map((i) => ({ ...i, k: i.id, name: s.exercises[i.exerciseId].name })) };
  ui.wdraft = { ...d, orig: strip(d) };
}
const isBlank = (i) => !M.cleanName(i.name) && !i.sets && !i.reps && !i.note;
const wdraftDirty = () => !!ui.wdraft && strip({ ...ui.wdraft, items: ui.wdraft.items.filter((i) => !isBlank(i)) }) !== ui.wdraft.orig;

async function saveWorkoutDraft() {
  const d = ui.wdraft;
  const items = d.items.filter((i) => !isBlank(i));
  if (items.some((i) => !M.cleanName(i.name))) { toast('Впиши название упражнения'); return false; }
  for (const i of items) {
    if (!i.exerciseId || !M.needsRenameChoice(s, i.exerciseId, i.name)) continue;
    const old = s.exercises[i.exerciseId].name;
    const a = await ask(`«${old}» → «${M.cleanName(i.name)}»`, 'Это то же упражнение с новым названием или другое?',
      [['same', 'То же, история сохранится', 'main'], ['new', 'Другое упражнение', 'plain']]);
    if (!a) return false;
    i.rename = a === 'same';
  }
  M.saveWorkout(s, today, d.programId, d.workoutId, { ...d, items });
  ui.wdraft = null;
  save();
  return true;
}

let leaving = false;
async function onRoute() {
  const r = route();
  const stay = r[0] === 'program' && r[1] === 'w' && r[3] === 'edit' && r[2] === ui.wdraft?.workoutId;
  ui.addOn = null;
  ui.point = null;
  if (ui.wdraft && !stay && !leaving) {
    if (wdraftDirty()) {
      const { workoutId } = ui.wdraft;
      leaving = true;
      render();
      const a = await ask('Сохранить изменения?', 'Тренировка изменена, но не сохранена.', [['yes', 'Сохранить', 'main'], ['no', 'Не сохранять', 'plain']]);
      const ok = a === 'no' || (a === 'yes' && await saveWorkoutDraft());
      leaving = false;
      if (ok) ui.wdraft = null; else { go(`#/program/w/${workoutId}/edit`); return; }
    } else ui.wdraft = null;
  }
  render();
  window.scrollTo(0, 0);
}

// ---------- Черновик новой программы ----------
const at = (root, path) => path.split('.').reduce((o, k) => o[k], ui[root]);
const newItem = (name = '') => ({ k: M.uid(), name, sets: '', reps: '', note: '' });
const newWorkout = () => ({ k: M.uid(), name: '', note: '', items: [], unknown: [] });

function draftFromText(text) {
  const d = parseProgram(text);
  return {
    mode: 'import', source: d.source,
    workouts: d.workouts.map((w) => {
      const items = w.items.map((i) => ({ ...i, k: M.uid() }));
      return { ...w, k: M.uid(), items, unknown: w.unknown.map((u) => ({ k: M.uid(), text: u.text, after: items[u.after]?.k || null })) };
    }),
  };
}

async function saveDraft() {
  const d = ui.draft;
  for (let t = 0; t < d.workouts.length; t += 1) {
    const bad = d.workouts[t].items.findIndex((i) => !isBlank(i) && !M.cleanName(i.name));
    if (bad >= 0) { ui.draftOpen = `${t}.${bad}`; render(); toast(`Впиши название упражнения в тренировке ${t + 1}`); return; }
  }
  const workouts = d.workouts.map((w) => ({
    name: w.name, items: w.items.filter((i) => !isBlank(i)),
    note: [w.note, ...w.unknown.map((u) => u.text)].filter(Boolean).join('\n'),
  })).filter((w) => w.items.length || M.cleanName(w.name) || w.note);
  if (!workouts.some((w) => w.items.length)) { toast('Добавь хотя бы одно упражнение'); return; }
  const gaps = workouts.flatMap((w) => w.items).filter(itemIncomplete).length;
  if (gaps) {
    const a = await ask('Не хватает данных', `Подходы или повторы не указаны: ${plural(gaps, 'упражнение', 'упражнения', 'упражнений')}. Можно сохранить так и дописать потом.`,
      [['fix', 'Вернуться и дописать', 'main'], ['save', 'Сохранить как есть', 'plain']]);
    if (a !== 'save') return;
  }
  M.saveProgram(s, today, { source: d.source, workouts });
  programSaved();
}
function programSaved() {
  Object.assign(ui, { draft: null, draftOpen: '', paste: '', entry: null, open: null });
  save();
  navigator.storage?.persist?.().catch(() => {});
  go('#/program');
  toast(s.meta.main.gymDays.some(Boolean) ? 'Программа сохранена' : 'Программа сохранена. Отметь дни в зале');
}

// ---------- Листы ----------
function pickDate(entry) {
  let month = monthKey(entry.date < today ? today : entry.date);
  return sheet(() => {
    const { y, m } = parts(`${month}-01`);
    return `<div class="line"><h2>${MONTHS[m]} ${y}</h2><div class="row-6"><button class="round-btn" ${attrs('m', { by: -1 })} aria-label="Предыдущий месяц">${icon('left', 16)}</button><button class="round-btn" ${attrs('m', { by: 1 })} aria-label="Следующий месяц">${icon('right', 16)}</button></div></div>
      <p>На какой день перенести? Остальные тренировки останутся на своих местах.</p>
      ${monthGrid(s, month, today, (date, cls, label, body) => `<button class="${cls}" ${attrs('close', { value: date })} aria-label="${label}" ${date === entry.date ? 'disabled' : ''}>${body}</button>`)}`;
  }, { onAct: (d, { draw }) => { month = addMonths(month, Number(d.by)); syncTo(month); draw(); } });
}

function findExercise() {
  let q = '';
  const all = trainedExercises(s);
  return sheet(() => {
    const list = all.filter((e) => M.nameKey(e.name).includes(M.nameKey(q)));
    return `<h2>Упражнение</h2><input class="field wide" data-in="q" placeholder="Поиск по названию" aria-label="Поиск по названию" autocomplete="off">
      <div class="sheet-list">${list.map((e) => `<button class="btn-line left" ${attrs('close', { value: e.id })}>${esc(e.name)}</button>`).join('') || '<p>Ничего не нашлось</p>'}</div>`;
  }, { onInput: (el, { draw }) => { q = el.value; draw(); } });
}

function syncTo(month) {
  const end = monthEnd(month);
  if (end > (s.meta.main.generatedUntil || '') && month <= addMonths(monthKey(today), 24)) { M.syncSchedule(s, today, end); save(); }
}

// ---------- Резервная копия ----------
async function exportFile() {
  const name = `workout-diary-${today}.json`;
  const file = new File([JSON.stringify(exportData(s))], name, { type: 'application/json' });
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!shared) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  M.setMeta(s, { lastBackupAt: today });
  commit();
}

const countText = (x) => `${plural(Object.values(x.sessions).filter(M.isDone).length, 'выполненная тренировка', 'выполненные тренировки', 'выполненных тренировок')}, ${plural(Object.keys(x.programs).length, 'программа', 'программы', 'программ')}`;

async function replaceWith(text, heading) {
  let next;
  try { next = importData(text); } catch (e) { toast(e.message || 'Не удалось прочитать файл'); return; }
  const a = await ask(heading, `В копии: ${countText(next)}. Сейчас на телефоне: ${countText(s)}. Текущие данные заменятся, но это можно будет отменить.`,
    [['yes', 'Заменить данные', 'main'], ['no', 'Оставить как есть', 'plain']]);
  if (a !== 'yes') return;
  try {
    await save();
    await db.replaceAll(next, exportData(s));
  } catch (e) { console.error(e); toast('Не удалось восстановить. Данные остались прежними'); return; }
  Object.assign(ui, { open: null, entry: null, exercise: null, wdraft: null });
  await reload();
  channel?.postMessage('changed');
  toast('Данные восстановлены');
}

function importFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.onchange = async () => { if (inp.files[0]) replaceWith(await inp.files[0].text(), 'Восстановить из копии?'); };
  inp.click();
}

// ---------- Действия ----------
const num = (d) => [d.id, Number(d.i), Number(d.j)];
const stamp = (id) => (s.entries[id].date === dayNow() && !s.sessions[id]?.finishedAt ? Date.now() : null);

const actions = {
  go: (d) => go(d.to),
  say: () => { ui.say += 1; render(); },
  async pet() {
    const a = await sheet(() => petPicker(s.meta.main.pet));
    if (!a) return;
    M.setMeta(s, { pet: a === 'none' ? null : a });
    commit();
  },
  toggle(d) {
    const x = M.viewSession(s, s.entries[d.id]);
    ui.open = { id: d.id, i: openIndex(x, ui) === Number(d.i) ? -1 : Number(d.i) };
    render();
  },
  tick(d) { const [id, i, j] = num(d); ui.open = { id, i }; M.toggleSet(s, id, i, j, stamp(id)); commit(); },
  'add-set': (d) => { const [id, i] = num(d); ui.open = { id, i }; M.addSet(s, id, i); commit(); },
  async 'del-set'(d) {
    const [id, i] = num(d);
    const it = M.viewSession(s, s.entries[id]).items[i];
    const last = it.results.at(-1);
    if (!M.isUntouched(it, last, it.results.length - 1) && (last.done || last.w !== null || last.r !== null)
      && await ask('Убрать подход?', `В нём уже записано: ${M.setText(last, '')}.`, [['yes', 'Убрать', 'main'], ['no', 'Оставить', 'plain']]) !== 'yes') return;
    ui.open = { id, i };
    M.removeSet(s, id, i);
    commit();
  },
  async 'ex-done'(d) {
    const [id, i] = num(d);
    const it = M.viewSession(s, s.entries[id]).items[i];
    const n = M.doneSets(it);
    let a = 'all';
    if (n) {
      a = await ask('Отмечены не все подходы', `Отмечено ${n} из ${it.results.length}. Остальные тоже сделаны?`,
        [['all', 'Да, отметить все', 'main'], ['close', `Нет, закончить: сделано ${n}`, 'plain']]);
    }
    if (!a) return;
    if (a === 'all') M.completeItem(s, id, i, stamp(id)); else M.closeItem(s, id, i);
    ui.open = null; // раскроется следующее несделанное
    document.activeElement?.blur();
    commit();
    const next = document.querySelector('.ex-head[aria-expanded=true]') || document.querySelectorAll('.ex-head')[i];
    const top = next.getBoundingClientRect().top;
    if (top < 80 || top > innerHeight * 0.5) window.scrollTo({ top: scrollY + top - 90, behavior: 'smooth' });
  },
  'ex-reopen'(d) { const [id, i] = num(d); ui.open = { id, i }; M.reopenItem(s, id, i); commit(); },
  finish(d) {
    if (!M.isDone(s.sessions[d.id])) { toast('Отметь галочкой хотя бы один подход'); return; }
    M.finishSession(s, d.id, Date.now());
    ui.entry = d.id;
    document.activeElement?.blur();
    commit();
    window.scrollTo(0, 0);
    let unit = Math.floor(Math.random() * 1000);
    sheet(() => finishView(s, s.sessions[d.id], unit), { cls: 'finish', onAct: (b, { draw }) => { if (b.act === 'unit') { unit += 1; draw(); } } });
  },
  resume: (d) => { M.resumeSession(s, d.id); ui.open = null; commit(); },
  async switch(d) {
    const e = s.entries[d.id];
    const w = await sheet(() => switcher(s, today, e));
    if (!w || w === e.workoutId) return;
    const r = M.switchWorkout(s, today, d.id, w);
    ui.entry = r.id;
    ui.open = null;
    commit();
    window.scrollTo(0, 0);
    if (r.kind === 'added') toast('Теперь сегодня две тренировки');
    if (r.kind === 'swapped') {
      toast(`Поменяли местами: прежняя теперь ${shortDate(r.date, today)}`, { label: 'Вернуть', run: () => {
        if (s.sessions[r.id]) { toast('Тренировка уже начата'); return; }
        M.switchWorkout(s, today, r.id, e.workoutId); ui.entry = d.id; commit();
      } });
    }
  },
  'pick-entry': (d) => { ui.entry = d.id; render(); },
  'open-today': (d) => { ui.entry = d.id; go('#/today'); },
  async 'pick-workout'({ w, date }) {
    const next = M.nextPlanned(s, today, w);
    let a = 'extra';
    if (next && next.date !== date) {
      a = await ask('Как добавить?', `Эта тренировка уже стоит ${shortDate(next.date, today)}.`,
        [['move', `Перенести с ${shortDate(next.date, today)}`, 'main'], ['extra', 'Добавить ещё одну', 'plain']]);
    }
    if (!a) return;
    if (a === 'move') { M.moveEntry(s, today, next.id, date); ui.entry = next.id; } else ui.entry = M.addExtra(s, today, w, date).id;
    ui.addOn = null;
    commit();
    window.scrollTo(0, 0);
  },
  'add-on': (d) => { ui.addOn = d.date; render(); },
  async move(d) {
    const date = await pickDate(s.entries[d.id]);
    if (!date) return;
    const busy = M.entriesOn(s, date).length > 0;
    M.moveEntry(s, today, d.id, date);
    save();
    go(`#/calendar/${date}`);
    toast(`Перенесено на ${shortDate(date, today)}${busy ? '. В этот день теперь две тренировки' : ''}`);
  },
  'drop-extra': (d) => { M.del(s, 'entries', d.id); commit(); },
  month: (d) => { ui.month = d.to; syncTo(d.to); render(); },

  'gym-day': (d) => { M.setGymDays(s, today, s.meta.main.gymDays.map((v, i) => (i === Number(d.i) ? !v : v))); commit(); },
  'add-workout'() {
    const w = { id: M.uid(), name: '', note: '', items: [] };
    M.changeWorkouts(s, today, M.activeProgram(s).id, (ws) => [...ws, w]);
    save();
    go(`#/program/w/${w.id}/edit`);
  },
  async 'workout-save'() { const { workoutId } = ui.wdraft; if (await saveWorkoutDraft()) go(`#/program/w/${workoutId}`); },
  'workout-move'(d) {
    M.changeWorkouts(s, today, ui.wdraft.programId, (ws) => {
      const i = ws.findIndex((w) => w.id === ui.wdraft.workoutId);
      ws.splice(i + Number(d.by), 0, ws.splice(i, 1)[0]);
      return ws;
    });
    commit();
  },
  async 'workout-copy'() {
    const { programId, workoutId } = ui.wdraft;
    if (wdraftDirty() && !await saveWorkoutDraft()) return;
    ui.wdraft = null;
    const id = M.uid();
    M.changeWorkouts(s, today, programId, (ws) => {
      const i = ws.findIndex((w) => w.id === workoutId);
      ws.splice(i + 1, 0, { ...ws[i], id, name: ws[i].name && `${ws[i].name} (копия)`, items: ws[i].items.map((x) => ({ ...x, id: M.uid() })) });
      return ws;
    });
    save();
    go(`#/program/w/${id}/edit`);
  },
  async 'workout-del'() {
    const { programId, workoutId } = ui.wdraft;
    if (await ask('Удалить тренировку из программы?', 'Прошлые результаты и прогресс останутся. Будущие дни перестроятся по кругу.', [['yes', 'Удалить', 'main'], ['no', 'Оставить', 'plain']]) !== 'yes') return;
    ui.wdraft = null;
    M.changeWorkouts(s, today, programId, (ws) => ws.filter((w) => w.id !== workoutId));
    save();
    go('#/program');
  },

  'item-add'(d) {
    const list = at(d.root, d.path);
    list.push(newItem());
    if (d.root === 'draft') ui.draftOpen = `${d.path.split('.')[1]}.${list.length - 1}`;
    render();
    document.querySelector(`[data-path="${d.path}.${list.length - 1}.name"]`)?.focus();
  },
  'item-del': (d) => { at(d.root, d.path).splice(Number(d.i), 1); ui.draftOpen = ''; render(); },
  'item-up': (d) => swap(d, -1),
  'item-down': (d) => swap(d, 1),

  manual: async () => {
    if (ui.draft && await ask('Есть несохранённый черновик', 'Продолжить его или начать заново?', [['keep', 'Продолжить', 'main'], ['new', 'Начать заново', 'plain']]).then((a) => { if (a === 'new') ui.draft = null; return !a; })) return;
    if (!ui.draft) { ui.draft = { mode: 'manual', source: '', workouts: [{ ...newWorkout(), items: [newItem()] }] }; ui.draftOpen = '0.0'; }
    go('#/program/review');
  },
  parse() {
    const d = draftFromText(ui.paste);
    if (!d.workouts.length) { toast('Сначала вставь текст программы'); return; }
    ui.draft = d;
    ui.draftOpen = '';
    go('#/program/review');
  },
  'draft-open': (d) => { ui.draftOpen = d.key; render(); },
  'draft-add-workout': () => { ui.draft.workouts.push(newWorkout()); render(); },
  async 'draft-del-workout'({ t }) {
    const w = ui.draft.workouts[t];
    if ((w.items.some((i) => !isBlank(i)) || w.unknown.length) && await ask('Убрать тренировку из черновика?', '', [['yes', 'Убрать', 'main'], ['no', 'Оставить', 'plain']]) !== 'yes') return;
    ui.draft.workouts.splice(Number(t), 1);
    ui.draftOpen = '';
    render();
  },
  'unk-note'({ t, k }) {
    const w = ui.draft.workouts[t];
    const [u] = w.unknown.splice(Number(k), 1);
    const item = w.items.find((i) => i.k === u.after) || w.items[0];
    item.note = [item.note, u.text].filter(Boolean).join('. ');
    render();
    toast(`Добавлено к «${item.name}»`);
  },
  'unk-item'({ t, k }) {
    const w = ui.draft.workouts[t];
    const [u] = w.unknown.splice(Number(k), 1);
    const i = w.items.findIndex((x) => x.k === u.after) + 1;
    w.items.splice(i, 0, newItem(u.text));
    ui.draftOpen = `${t}.${i}`;
    render();
  },
  'unk-drop': ({ t, k }) => { ui.draft.workouts[t].unknown.splice(Number(k), 1); render(); },
  'draft-save': saveDraft,
  async revive(d) {
    if (await ask('Вернуть эту программу?', 'Она начнётся с первой тренировки. Текущая уйдёт в архив, история сохранится.', [['yes', 'Вернуть', 'main'], ['no', 'Отмена', 'plain']]) !== 'yes') return;
    M.saveProgram(s, today, M.programDraft(s, s.programs[d.id]));
    programSaved();
  },

  'pick-exercise': (d) => { ui.exercise = d.id; ui.point = null; render(); },
  async 'find-exercise'() { const id = await findExercise(); if (id) actions['pick-exercise']({ id }); },
  period: (d) => { ui.period = d.k; ui.point = null; render(); },
  point: (d) => { ui.point = ui.point === d.id ? null : d.id; render(); },
  export: exportFile,
  import: importFile,
  async 'undo-import'() { const c = await db.safetyCopy(); if (c) replaceWith(JSON.stringify(c.data), 'Вернуть данные до восстановления?'); },
};
function swap(d, by) {
  const list = at(d.root, d.path);
  const i = Number(d.i);
  [list[i], list[i + by]] = [list[i + by], list[i]];
  if (d.root === 'draft') ui.draftOpen = `${d.path.split('.')[1]}.${i + by}`;
  render();
}

const inputs = {
  w(el) {
    const t = el.value.replace(/[^\d.,]/g, '').replace(/([.,].*)[.,]/g, '$1');
    if (t !== el.value) el.value = t;
    const [id, i, j] = num(el.dataset);
    M.setResult(s, id, i, j, { w: M.parseWeight(t) });
    save();
  },
  r(el) {
    const t = el.value.replace(/\D/g, '').slice(0, 4);
    if (t !== el.value) el.value = t;
    const [id, i, j] = num(el.dataset);
    M.setResult(s, id, i, j, { r: M.parseReps(t) });
    save();
  },
  draft(el) {
    const keys = el.dataset.path.split('.');
    const key = keys.pop();
    (keys.length ? at(el.dataset.root, keys.join('.')) : ui[el.dataset.root])[key] = el.value;
    keepUi();
  },
  paste(el) { ui.paste = el.value; keepUi(); },
};

$('app').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && actions[b.dataset.act]) actions[b.dataset.act](b.dataset);
});
$('app').addEventListener('input', (e) => inputs[e.target.dataset.in]?.(e.target));
$('app').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.nodeName === 'INPUT') e.target.blur(); });
// «12,» после выхода из поля становится «12»
$('app').addEventListener('focusout', (e) => { if (['w', 'r'].includes(e.target.dataset?.in)) setTimeout(render); });

// ---------- Запуск ----------
async function reload() {
  s = await db.load();
  const c = await db.safetyCopy();
  hasSafety = !!c && (c.data.programs.length > 0 || c.data.sessions.length > 0);
  newDay();
}
function newDay() {
  const now = toKey(new Date());
  if (now !== today) { today = now; ui.month = monthKey(now); }
  const end = M.HORIZON_DAYS;
  const until = toKey(new Date(Date.now() + end * 864e5));
  M.syncSchedule(s, today, until);
  M.fillPlannedReps(s, today);
  save();
  render();
}

window.addEventListener('hashchange', onRoute);
document.addEventListener('visibilitychange', () => { if (s && document.visibilityState === 'visible') newDay(); });
setInterval(() => { if (s && toKey(new Date()) !== today) newDay(); }, 30000);
if (channel) channel.onmessage = reload;

try {
  await db.open();
  await reload();
  if (wdraftDirty() && M.activeProgram(s)?.id === ui.wdraft.programId) go(`#/program/w/${ui.wdraft.workoutId}/edit`);
} catch (e) {
  console.error(e);
  $('screen').innerHTML = '<section class="glass card"><h2>Не удалось открыть данные</h2><p class="muted">Закрой приложение и открой снова. В режиме инкогнито дневник не работает: браузер не даёт хранить данные.</p></section>';
}

if ('serviceWorker' in navigator) {
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js').catch(() => null);
  const offer = (w) => toast('Есть новая версия', { label: 'Обновить', sticky: true, run: () => { updating = true; w.postMessage('activate'); } });
  if (reg?.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg?.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
  });
}
