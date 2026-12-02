// Резервная копия: один JSON-файл со всеми данными.
import { STORES, emptyState } from './model.js';
import { isDateKey } from './dates.js';

const FORMAT = 'workout-diary';
const VERSION = 1;

export function exportData(s, now = new Date()) {
  const out = { format: FORMAT, version: VERSION, exportedAt: now.toISOString() };
  for (const st of STORES) out[st] = Object.values(s[st]);
  return out;
}

class BadFile extends Error {}
const need = (ok, what) => { if (!ok) throw new BadFile(`Файл повреждён: ${what}`); };
const str = (v) => typeof v === 'string';
const numOrNull = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const id = (v) => str(v) && /^[\w-]{1,64}$/.test(v);
const date = (v) => isDateKey(v);

function planItem(i, exercises) {
  need(i && exercises[i.exerciseId], 'упражнение не найдено в базе');
  need(numOrNull(i.sets) && str(i.reps) && str(i.note), 'неверный план упражнения');
}
function plan(p, exercises) {
  need(p && str(p.name) && str(p.note) && numOrNull(p.no) && Array.isArray(p.items), 'неверный план тренировки');
  p.items.forEach((i) => { planItem(i, exercises); need(str(i.name), 'нет названия упражнения'); });
}

/** Проверяет файл целиком и только потом возвращает новое состояние. */
export function importData(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new BadFile('Это не файл резервной копии'); }
  if (!raw || raw.format !== FORMAT) throw new BadFile('Это не файл резервной копии дневника');
  if (raw.version > VERSION) throw new BadFile('Копия сделана в более новой версии приложения. Сначала обнови его');
  const s = emptyState();
  for (const st of STORES) {
    need(Array.isArray(raw[st]), `нет раздела ${st}`);
    for (const rec of raw[st]) {
      need(rec && id(rec.id) && !Object.hasOwn(s[st], rec.id) || (st === 'meta' && rec.id === 'main'), `запись в ${st}`);
      s[st][rec.id] = rec;
    }
  }
  const ex = s.exercises;
  for (const e of Object.values(ex)) need(str(e.name) && e.name, 'упражнение без названия');
  for (const p of Object.values(s.programs)) {
    need(['active', 'archived'].includes(p.status) && date(p.startDate) && Array.isArray(p.workouts), 'программа');
    need(p.archivedAt === null || date(p.archivedAt), 'дата архива');
    for (const w of p.workouts) {
      need(w && id(w.id) && str(w.name) && str(w.note) && Array.isArray(w.items), 'тренировка программы');
      w.items.forEach((i) => planItem(i, ex));
    }
  }
  need(Object.values(s.programs).filter((p) => p.status === 'active').length <= 1, 'несколько текущих программ');
  for (const e of Object.values(s.entries)) {
    need(date(e.date) && (e.slotDate === null || date(e.slotDate)) && s.programs[e.programId] && str(e.workoutId) && Number.isInteger(e.idx) && e.idx >= 0, 'запись календаря');
    if (e.snap) plan(e.snap, ex);
  }
  for (const x of Object.values(s.sessions)) {
    need(s.entries[x.id] && date(x.date) && x.date === s.entries[x.id].date && numOrNull(x.finishedAt), 'тренировка');
    plan(x, ex);
    for (const i of x.items) {
      need(Array.isArray(i.results) && i.results.length > 0 && [undefined, true, false].includes(i.closed), 'подходы');
      for (const r of i.results) need(r && numOrNull(r.w) && numOrNull(r.r) && typeof r.done === 'boolean' && numOrNull(r.at), 'подход');
    }
  }
  const m = s.meta.main;
  need(Array.isArray(m.gymDays) && m.gymDays.length === 7 && m.gymDays.every((d) => typeof d === 'boolean'), 'дни в зале');
  need(m.generatedUntil === null || date(m.generatedUntil), 'расписание');
  return s;
}
