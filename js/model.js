// Вся логика данных. Без DOM и без базы, поэтому проверяется тестами.
//
// План и факт лежат раздельно:
//   exercises — упражнение с постоянным id;
//   programs  — программа: тренировки по кругу, в них плановые упражнения;
//   entries   — место в календаре: какая тренировка на какую дату;
//   sessions  — факт: снимок плана на момент начала и результаты подходов.
// id сессии равен id записи календаря, поэтому второй сессии появиться не может.
import { addDays, weekday } from './dates.js';

export const STORES = ['exercises', 'programs', 'entries', 'sessions', 'meta'];
export const HORIZON_DAYS = 62;
const MAX_SETS = 30;

export const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));

export function emptyState() {
  return {
    exercises: {}, programs: {}, entries: {}, sessions: {},
    meta: { main: { id: 'main', gymDays: Array(7).fill(false), generatedUntil: null, lastBackupAt: null } },
    ops: new Map(), // что нужно записать в базу
  };
}

export function put(s, store, rec) {
  s[store][rec.id] = rec;
  s.ops.set(`${store}/${rec.id}`, { store, id: rec.id });
  return rec;
}
export function del(s, store, id) {
  delete s[store][id];
  s.ops.set(`${store}/${id}`, { store, id });
}
export const setMeta = (s, patch) => put(s, 'meta', { ...s.meta.main, ...patch });

// ---------- Упражнения ----------

export const cleanName = (name) => String(name || '').replace(/\s+/g, ' ').trim();
export const nameKey = (name) => cleanName(name).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();

export function findExercise(s, name) {
  const key = nameKey(name);
  return key ? Object.values(s.exercises).find((e) => nameKey(e.name) === key) || null : null;
}

export function ensureExercise(s, name) {
  return findExercise(s, name) || put(s, 'exercises', { id: uid(), name: cleanName(name) });
}

const exerciseHasHistory = (s, id) => Object.values(s.sessions).some((x) => x.items.some((i) => i.exerciseId === id));

/** Новое название: это исправление старого или другое упражнение? Спрашиваем, только если есть что терять. */
export function needsRenameChoice(s, exerciseId, name) {
  const prev = s.exercises[exerciseId];
  if (!prev || nameKey(prev.name) === nameKey(name) || findExercise(s, name)) return false;
  return exerciseHasHistory(s, exerciseId);
}

function resolveExercise(s, item) {
  const prev = item.exerciseId && s.exercises[item.exerciseId];
  const name = cleanName(item.name);
  if (prev && nameKey(prev.name) === nameKey(name)) {
    if (prev.name !== name) put(s, 'exercises', { ...prev, name });
    return prev.id;
  }
  const found = findExercise(s, name);
  if (found) return found.id;
  if (prev && item.rename) return put(s, 'exercises', { ...prev, name }).id;
  return ensureExercise(s, name).id;
}

// ---------- План ----------

/** «4» → 4, пусто или мусор → null (недостающее не выдумываем). */
export function parseSets(v) {
  const n = parseInt(v, 10);
  return n > 0 ? Math.min(n, MAX_SETS) : null;
}
export const cleanReps = (v) => cleanName(v).replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1–');

export function planText(item) {
  if (!item.sets && !item.reps) return 'не указано';
  return `${item.sets || '?'} × ${item.reps || '?'}`;
}

/** Единица в колонке «повторы»: у планки это секунды. */
export function repsUnit(item) {
  if (/\d\s*(сек|sec)/i.test(item.reps) || /\d\s*с$/i.test(item.reps)) return 'сек';
  if (/\d\s*мин/i.test(item.reps)) return 'мин';
  return '';
}

export const activeProgram = (s) => Object.values(s.programs).find((p) => p.status === 'active') || null;

const draftItems = (s, items) => items.filter((i) => cleanName(i.name)).map((i) => ({
  id: i.id || uid(), exerciseId: resolveExercise(s, i), sets: parseSets(i.sets), reps: cleanReps(i.reps), note: cleanName(i.note),
}));

/** Сохраняет новую программу, прежнюю отправляет в архив. История не меняется. */
export function saveProgram(s, today, draft) {
  const old = activeProgram(s);
  if (old) {
    syncSchedule(s, today, today);
    for (const e of Object.values(s.entries)) {
      if (e.programId !== old.id || e.date < today || s.sessions[e.id]) continue;
      // Пропущенное занятие, перенесённое вперёд, возвращается на свою дату как пропуск.
      if (e.slotDate && e.slotDate < today) put(s, 'entries', { ...e, date: e.slotDate, snap: entryPlan(s, e) });
      else del(s, 'entries', e.id);
    }
    put(s, 'programs', { ...old, status: 'archived', archivedAt: today });
  }
  const busyToday = Object.values(s.entries).some((e) => e.date === today && s.sessions[e.id]);
  const startDate = busyToday ? addDays(today, 1) : today;
  const program = put(s, 'programs', {
    id: uid(), status: 'active', startDate, archivedAt: null, source: draft.source || '',
    workouts: draft.workouts.map((w) => ({
      id: uid(), name: cleanName(w.name), note: String(w.note || '').trim(),
      items: draftItems(s, w.items.map(({ id, ...i }) => i)),
    })),
  });
  setMeta(s, { generatedUntil: addDays(startDate, -1) });
  syncSchedule(s, today, addDays(today, HORIZON_DAYS));
  return program;
}

/** Черновик из готовой программы: чтобы вернуть её из архива. */
export function programDraft(s, program) {
  return {
    source: program.source,
    workouts: program.workouts.map((w) => ({
      name: w.name, note: w.note,
      items: w.items.map((i) => ({ exerciseId: i.exerciseId, name: s.exercises[i.exerciseId].name, sets: i.sets, reps: i.reps, note: i.note })),
    })),
  };
}

export function saveWorkout(s, today, programId, workoutId, draft) {
  syncSchedule(s, today, today);
  const p = s.programs[programId];
  const items = draftItems(s, draft.items);
  put(s, 'programs', { ...p, workouts: p.workouts.map((w) => (w.id === workoutId
    ? { ...w, name: cleanName(draft.name), note: String(draft.note || '').trim(), items } : w)) });
}

/** Меняет список тренировок (добавить, удалить, переставить) и обновляет будущие дни. */
export function changeWorkouts(s, today, programId, fn) {
  syncSchedule(s, today, today);
  const p = s.programs[programId];
  put(s, 'programs', { ...p, workouts: fn(p.workouts.slice()) });
  rebuildSchedule(s, today);
}

// ---------- Расписание ----------

/** План записи: сессия → замороженный снимок → текущая программа. */
export function entryPlan(s, e) {
  if (e.snap) return e.snap;
  const p = s.programs[e.programId];
  const index = p ? p.workouts.findIndex((w) => w.id === e.workoutId) : -1;
  if (index < 0) return { no: e.idx + 1, name: '', note: '', items: [] };
  const w = p.workouts[index];
  return {
    no: index + 1, name: w.name, note: w.note,
    items: w.items.map((i) => ({ exerciseId: i.exerciseId, name: s.exercises[i.exerciseId].name, sets: i.sets, reps: i.reps, note: i.note })),
  };
}

function nextIndex(p, e) {
  const i = p.workouts.findIndex((w) => w.id === e.workoutId);
  return (i >= 0 ? i + 1 : e.idx) % p.workouts.length;
}

/**
 * Достраивает календарь до даты until. Каждый день в зале получает следующую тренировку по кругу.
 * slotDate — исходное место в круге. Перенос меняет только date, поэтому остальные
 * не сдвигаются, а освободившийся день не заполняется повторно.
 */
export function syncSchedule(s, today, until) {
  const p = activeProgram(s);
  const { gymDays, generatedUntil } = s.meta.main;
  if (p && p.workouts.length) {
    const from = addDays(generatedUntil || addDays(p.startDate, -1), 1);
    if (from <= until) {
      const own = Object.values(s.entries).filter((e) => e.programId === p.id && e.slotDate);
      const bySlot = new Map(own.map((e) => [e.slotDate, e]));
      // День отключили, но его тренировка уже перенесена сюда: вторую не ставим.
      const taken = new Set(own.filter((e) => e.date !== e.slotDate && !gymDays[weekday(e.slotDate)]).map((e) => e.date));
      const last = own.filter((e) => e.slotDate < from).sort((a, b) => (a.slotDate < b.slotDate ? 1 : -1))[0];
      let idx = last ? nextIndex(p, last) : 0;
      for (let d = from; d <= until; d = addDays(d, 1)) {
        const kept = bySlot.get(d);
        if (kept) { idx = nextIndex(p, kept); continue; }
        if (!gymDays[weekday(d)] || taken.has(d)) continue;
        put(s, 'entries', { id: uid(), programId: p.id, workoutId: p.workouts[idx].id, idx, slotDate: d, date: d, snap: null });
        idx = (idx + 1) % p.workouts.length;
      }
      setMeta(s, { generatedUntil: until });
    }
  }
  // Прошедшие дни замораживаем: правка программы их больше не изменит.
  for (const e of Object.values(s.entries)) {
    if (e.date < today && !e.snap && !s.sessions[e.id]) put(s, 'entries', { ...e, snap: entryPlan(s, e) });
  }
}

/** Пересобирает будущее. Прошлое, начатые и вручную перенесённые тренировки остаются. */
function rebuildSchedule(s, today) {
  const p = activeProgram(s);
  if (!p) return;
  for (const e of Object.values(s.entries)) {
    if (e.programId !== p.id || e.date < today || s.sessions[e.id]) continue;
    const gone = !e.snap && !p.workouts.some((w) => w.id === e.workoutId);
    if (gone || e.date === e.slotDate) del(s, 'entries', e.id);
  }
  const start = addDays(p.startDate, -1);
  const yesterday = addDays(today, -1);
  setMeta(s, { generatedUntil: start > yesterday ? start : yesterday });
  syncSchedule(s, today, addDays(today, HORIZON_DAYS));
}

export function setGymDays(s, today, gymDays) {
  syncSchedule(s, today, today);
  setMeta(s, { gymDays });
  rebuildSchedule(s, today);
}

export const entriesOn = (s, date) => Object.values(s.entries).filter((e) => e.date === date)
  .sort((a, b) => ((a.slotDate || '9') + a.id < (b.slotDate || '9') + b.id ? -1 : 1));

export function moveEntry(s, today, id, date) {
  const e = s.entries[id];
  const p = s.programs[e.programId];
  const alive = p && p.status === 'active' && p.workouts.some((w) => w.id === e.workoutId);
  put(s, 'entries', { ...e, date, snap: alive && date >= today ? null : entryPlan(s, e) });
  if (s.sessions[id]) put(s, 'sessions', { ...s.sessions[id], date });
}

/** Тренировка вне расписания. Круг не сдвигает. */
export function addExtra(s, today, workoutId, date) {
  const p = activeProgram(s);
  const idx = p.workouts.findIndex((w) => w.id === workoutId);
  const e = put(s, 'entries', { id: uid(), programId: p.id, workoutId, idx, slotDate: null, date, snap: null });
  if (date < today) put(s, 'entries', { ...e, snap: entryPlan(s, e) });
  return s.entries[e.id];
}

export const nextPlanned = (s, today, workoutId) => Object.values(s.entries)
  .filter((e) => e.workoutId === workoutId && e.date > today && !s.sessions[e.id])
  .sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;

/**
 * Другая тренировка вместо выбранной. Обычно две тренировки меняются днями.
 * Начатая остаётся на месте с записями, другая встаёт рядом. Добавленная вне расписания просто заменяется.
 */
export function switchWorkout(s, today, id, workoutId) {
  const e = s.entries[id];
  const here = entriesOn(s, e.date).find((o) => o.workoutId === workoutId && !s.sessions[o.id]?.finishedAt);
  if (here) return { kind: 'here', id: here.id };
  const started = !!s.sessions[id];
  if (!started && !e.slotDate) {
    put(s, 'entries', { ...e, workoutId, idx: activeProgram(s).workouts.findIndex((w) => w.id === workoutId), snap: null });
    return { kind: 'replaced', id };
  }
  const next = nextPlanned(s, today, workoutId);
  if (!next) return { kind: 'added', id: addExtra(s, today, workoutId, e.date).id };
  const date = next.date;
  moveEntry(s, today, next.id, e.date);
  if (started) return { kind: 'added', id: next.id };
  moveEntry(s, today, id, date);
  return { kind: 'swapped', id: next.id, date };
}

// ---------- Выполнение ----------

/**
 * Повторы из плана для подхода j: «12» → 12, «40 сек» → 40, «12–10–8» и «12/10/8» → по подходам.
 * У диапазона «10–12» берём нижнюю границу, чтобы не завысить результат. «До отказа» → пусто.
 */
export function plannedReps(item, j) {
  const m = /^\d{1,4}(?:\s*[–,/-]\s*\d{1,4})*/.exec(item.reps);
  if (!m) return null;
  const nums = m[0].match(/\d+/g).map(Number);
  if (nums.length === 2 && /[–-]/.test(m[0])) return Math.min(...nums);
  return nums[Math.min(j, nums.length - 1)];
}
const newSet = (item, j) => ({ w: null, r: plannedReps(item, j), done: false, at: null });

/** Сессия для показа. Пока ничего не введено, она не сохраняется и следует за программой. */
export function viewSession(s, e) {
  if (s.sessions[e.id]) return s.sessions[e.id];
  const plan = entryPlan(s, e);
  return {
    id: e.id, date: e.date, programId: e.programId, workoutId: e.workoutId, no: plan.no, name: plan.name, note: plan.note, finishedAt: null,
    items: plan.items.map((i) => ({ ...i, results: Array.from({ length: i.sets || 1 }, (_, j) => newSet(i, j)) })),
  };
}

/** В подходе нет ничего, кроме подставленных из плана повторов. */
export const isUntouched = (item, r, j) => !r.done && r.w === null && r.r === plannedReps(item, j);
const isPristine = (x) => !x.finishedAt && x.items.every((i) => !i.closed && i.results.length === (i.sets || 1)
  && i.results.every((r, j) => isUntouched(i, r, j)));

function change(s, id, i, fn) {
  const cur = viewSession(s, s.entries[id]);
  const next = { ...cur, items: cur.items.map((it, k) => (k === i ? { ...it, ...fn(it.results.slice(), it) } : it)) };
  if (isPristine(next)) { if (s.sessions[id]) del(s, 'sessions', id); } else put(s, 'sessions', next);
}

export const setResult = (s, id, i, j, patch) => change(s, id, i, (rs) => { rs[j] = { ...rs[j], ...patch }; return { results: rs }; });
/** now = null, когда результат вписывают задним числом: на длительность это не влияет. */
export const toggleSet = (s, id, i, j, now) => change(s, id, i, (rs, it) => {
  const was = rs[j].done;
  rs[j] = { ...rs[j], done: !was, at: was ? null : now };
  return { results: rs, closed: !was && !!it.closed };
});
/** «Упражнение сделано»: отмечает оставшиеся подходы. */
export const completeItem = (s, id, i, now) => change(s, id, i, (rs) => ({ results: rs.map((r) => (r.done ? r : { ...r, done: true, at: now })), closed: false }));
/** Закончить с тем, что отмечено. Остальные подходы остаются невыполненными. */
export const closeItem = (s, id, i) => change(s, id, i, (rs) => ({ results: rs, closed: true }));
/** Вернуть в работу: вес и повторы остаются, галочки снимаются, если упражнение закрыто ими. */
export const reopenItem = (s, id, i) => change(s, id, i, (rs, it) => ({ results: it.closed ? rs : rs.map((r) => ({ ...r, done: false, at: null })), closed: false }));
export const addSet = (s, id, i) => change(s, id, i, (rs, it) => ({ results: rs.length < MAX_SETS ? [...rs, newSet(it, rs.length)] : rs, closed: false }));
export const removeSet = (s, id, i) => change(s, id, i, (rs) => ({ results: rs.length > 1 ? rs.slice(0, -1) : rs }));

export const finishSession = (s, id, now) => put(s, 'sessions', { ...s.sessions[id], finishedAt: now });
export const resumeSession = (s, id) => put(s, 'sessions', { ...s.sessions[id], finishedAt: null });

export const doneSets = (item) => item.results.filter((r) => r.done).length;
export const itemDone = (item) => !!item.closed || (item.results.length > 0 && item.results.every((r) => r.done));

/** Один раз подставляет повторы в тренировки, начатые до появления этой функции. */
export function fillPlannedReps(s, today) {
  if (s.meta.main.repsFilled) return;
  for (const x of Object.values(s.sessions)) {
    if (x.date < today) continue;
    put(s, 'sessions', { ...x, items: x.items.map((it) => ({ ...it, results: it.results.map((r, j) => (!r.done && r.r === null ? { ...r, r: plannedReps(it, j) } : r)) })) });
  }
  setMeta(s, { repsFilled: true });
}
export const isDone = (x) => !!x && x.items.some((i) => i.results.some((r) => r.done));

const ticks = (x) => x.items.flatMap((i) => i.results).filter((r) => r.done && r.at).map((r) => r.at);
/** От первой отмеченной галочки до последней, мс. */
export function duration(x) {
  const t = ticks(x);
  return t.length ? Math.max(...t) - Math.min(...t) : 0;
}

export function entryStatus(s, e, today) {
  if (isDone(s.sessions[e.id])) return 'done';
  return e.date < today ? 'missed' : 'planned';
}

/** Тренировка, начатая до полуночи, остаётся на экране «Сегодня», пока она идёт. */
export function trainingDay(s, today, now) {
  const yesterday = addDays(today, -1);
  const going = entriesOn(s, yesterday).some((e) => {
    const x = s.sessions[e.id];
    return x && !x.finishedAt && now - Math.max(0, ...ticks(x)) < 2 * 3600e3;
  });
  return going ? yesterday : today;
}

// ---------- Ввод чисел ----------

/** Пустое поле — null, и это не то же самое, что 0. */
export function parseWeight(text) {
  const t = String(text).trim().replace(',', '.');
  if (!/^(\d{1,4}(\.\d{0,3})?|\.\d{1,3})$/.test(t)) return null;
  return Number(t);
}
export const parseReps = (text) => (/^\d{1,4}$/.test(String(text).trim()) ? Number(text) : null);
export const fmt = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');

export function setText(r, unit) {
  const reps = r.r === null ? '' : `${r.r}${unit ? ` ${unit}` : ''}`;
  if (r.w !== null) return reps ? `${fmt(r.w)} кг × ${reps}` : `${fmt(r.w)} кг`;
  return reps ? (unit ? reps : `× ${reps}`) : 'выполнен';
}
