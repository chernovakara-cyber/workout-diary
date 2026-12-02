// Прогресс и статистика. Считаются заново из сессий, поэтому правка истории сразу видна.
import { addDays, addMonths, monthKey, weekStart, diffDays, monthStart, monthEnd } from './dates.js';
import { isDone, duration } from './model.js';

export const PERIODS = [['1m', 'Месяц', 1], ['3m', '3 мес', 3], ['6m', 'Полгода', 6], ['1y', 'Год', 12], ['all', 'Всё', 0]];

/** Точка на тренировку: максимальный вес среди выполненных подходов. */
export function series(s, exerciseId) {
  const pts = [];
  for (const x of Object.values(s.sessions)) {
    let best = null;
    for (const i of x.items) {
      if (i.exerciseId !== exerciseId) continue;
      for (const r of i.results) {
        if (!r.done || r.w === null) continue;
        if (!best || r.w > best.w || (r.w === best.w && (r.r || 0) > (best.r || 0))) best = { w: r.w, r: r.r };
      }
    }
    if (best) pts.push({ date: x.date, id: x.id, ...best });
  }
  return pts.sort((a, b) => (a.date + a.id < b.date + b.id ? -1 : 1));
}

export function periodStart(period, today) {
  const months = PERIODS.find((p) => p[0] === period)[2];
  if (!months) return '0000-00-00';
  const m = addMonths(monthKey(today), -months);
  const day = `${m}-${today.slice(8)}`;
  return day > monthEnd(m) ? monthEnd(m) : day;
}

export function progress(s, exerciseId, period, today) {
  const all = series(s, exerciseId);
  const pts = all.filter((p) => p.date >= periodStart(period, today));
  const first = pts[0];
  const last = pts[pts.length - 1];
  const gain = pts.length >= 2 ? Math.round((last.w - first.w) * 1000) / 1000 : null;
  return {
    pts, first, last, gain,
    gainPct: gain !== null && first.w > 0 ? Math.round((gain / first.w) * 100) : null,
    current: all[all.length - 1] || null,
    record: all.reduce((a, p) => (!a || p.w > a.w || (p.w === a.w && (p.r || 0) > (a.r || 0)) ? p : a), null),
  };
}

/** Упражнения, где вес в этой тренировке больше, чем во всех остальных. Первый записанный вес рекордом не считается. */
export function newRecords(s, x) {
  const out = [];
  for (const id of new Set(x.items.map((i) => i.exerciseId))) {
    const pts = series(s, id);
    const now = pts.find((p) => p.id === x.id);
    const before = pts.filter((p) => p.id !== x.id);
    if (!now || !before.length) continue;
    const gain = Math.round((now.w - Math.max(...before.map((p) => p.w))) * 1000) / 1000;
    if (gain > 0) out.push({ name: s.exercises[id].name, w: now.w, gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/** Упражнения с выполненными подходами, недавние первыми. */
export function trainedExercises(s) {
  const last = new Map();
  for (const x of Object.values(s.sessions)) {
    for (const i of x.items) {
      if (i.results.some((r) => r.done) && (last.get(i.exerciseId) || '') < x.date) last.set(i.exerciseId, x.date);
    }
  }
  return [...last].sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0)).map(([id]) => s.exercises[id]).filter(Boolean);
}

/**
 * Процент плана за месяц: выполненные из запланированных, чей день уже прошёл.
 * Сегодняшняя входит в расчёт, только когда выполнена. Тренировки сверх плана процент не меняют.
 */
export function summary(s, today) {
  const month = monthKey(today);
  const week = weekStart(today);
  const done = Object.values(s.sessions).filter(isDone);
  const inMonth = done.filter((x) => x.date >= monthStart(month) && x.date <= monthEnd(month));
  let planned = 0;
  let completed = 0;
  for (const e of Object.values(s.entries)) {
    if (!e.slotDate || monthKey(e.date) !== month || e.date > today) continue;
    const ok = isDone(s.sessions[e.id]);
    if (e.date === today && !ok) continue;
    planned += 1;
    if (ok) completed += 1;
  }
  return {
    week: done.filter((x) => x.date >= week && x.date <= addDays(week, 6)).length,
    month: inMonth.length,
    planPct: planned ? Math.round((completed / planned) * 100) : null,
    monthMs: inMonth.reduce((a, x) => a + duration(x), 0),
  };
}

/** Координаты графика; по горизонтали — настоящие даты. */
export function chartPoints(pts, { w, top, bottom, pad }) {
  const ws = pts.map((p) => p.w);
  const lo = Math.min(...ws);
  const hi = Math.max(...ws);
  const span = diffDays(pts[0].date, pts[pts.length - 1].date);
  return pts.map((p, i) => ({
    ...p,
    x: pad + (span ? diffDays(pts[0].date, p.date) / span : i / Math.max(1, pts.length - 1)) * (w - pad * 2),
    y: hi === lo ? (top + bottom) / 2 : bottom - 18 - ((p.w - lo) / (hi - lo)) * (bottom - 18 - top),
  }));
}
