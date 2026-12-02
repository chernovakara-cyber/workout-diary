import { esc, title, icon, attrs, durationText, plural } from '../ui.js';
import { shortDate, dayMonth, parts, MONTHS } from '../dates.js';
import { fmt } from '../model.js';
import { PERIODS, progress, trainedExercises, summary, chartPoints } from '../stats.js';

const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
const setOf = (p) => `${fmt(p.w)} кг${p.r ? ` × ${p.r}` : ''}`;

function chart(g, ui, today) {
  if (g.pts.length < 2) return '<div class="no-chart">Для графика нужно минимум две тренировки с весом за выбранный период</div>';
  const box = { w: 318, top: 14, bottom: 136, pad: 10 };
  const pts = chartPoints(g.pts, box);
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const sel = pts.find((p) => p.id === ui.point);
  const r = pts.length > 30 ? 2.5 : 4.5;
  return `<svg class="chart" viewBox="0 0 ${box.w} 150" role="img" aria-label="График рабочего веса: от ${fmt(g.first.w)} до ${fmt(g.last.w)} кг">
      ${[14, 75, 136].map((y) => `<line x1="0" x2="${box.w}" y1="${y}" y2="${y}"></line>`).join('')}
      <polygon points="${pts[0].x.toFixed(1)},136 ${line} ${pts[pts.length - 1].x.toFixed(1)},136"></polygon><polyline points="${line}"></polyline>
      ${pts.map((p) => `<g ${attrs('point', { id: p.id })}><circle class="hit" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="14"></circle><circle class="dot ${sel === p ? 'on' : ''}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}"></circle></g>`).join('')}
    </svg>
    <div class="line small muted">${sel ? `<span></span><b>${shortDate(sel.date, today)} · ${setOf(sel)}</b><span></span>` : `<span>${shortDate(g.first.date, today)} · ${fmt(g.first.w)} кг</span><span>${shortDate(g.last.date, today)} · ${fmt(g.last.w)} кг</span>`}</div>`;
}

function exerciseBlock({ s, ui, today }, list) {
  const cur = list.find((e) => e.id === ui.exercise) || list[0];
  const g = progress(s, cur.id, ui.period, today);
  const shown = list.slice(0, 8);
  if (!shown.includes(cur)) shown.unshift(cur);
  const gainNote = g.gain === null ? 'нужно минимум 2 тренировки' : `${g.gainPct === null ? '' : `${signed(g.gainPct)}% · `}с ${shortDate(g.first.date, today)}`;
  return `<div class="pills">${list.length > 5 ? `<button class="pill ico" ${attrs('find-exercise')} aria-label="Найти упражнение">${icon('search', 17)}</button>` : ''}
      ${shown.map((e) => `<button class="pill" aria-pressed="${e === cur}" ${attrs('pick-exercise', { id: e.id })}>${esc(e.name)}</button>`).join('')}</div>
    <div class="glass seg">${PERIODS.map(([k, l]) => `<button aria-pressed="${k === ui.period}" ${attrs('period', { k })}>${l}</button>`).join('')}</div>
    <div class="two"><section class="tile dark"><span>Рабочий вес</span><b>${g.current ? `${fmt(g.current.w)} кг` : '—'}</b><small>${g.current ? `последний раз ${shortDate(g.current.date, today)}` : 'вес не записан'}</small></section>
    <section class="tile glass"><span>Прирост</span><b>${g.gain === null ? '—' : `${signed(g.gain)} кг`}</b><small>${gainNote}</small></section></div>
    <section class="glass card-chart"><h2>Динамика веса</h2><small class="muted">Максимальный вес выполненного подхода за тренировку</small>${chart(g, ui, today)}</section>
    ${g.record ? `<section class="glass-soft record"><span>${icon('cup', 22, 2)}</span><div><small>Личный рекорд</small><b>${setOf(g.record)} · ${dayMonth(g.record.date)}${parts(g.record.date).y === parts(today).y ? '' : ` ${parts(g.record.date).y}`}</b></div></section>` : ''}`;
}

export function progressScreen(ctx) {
  const { s, today } = ctx;
  const list = trainedExercises(s);
  const t = summary(s, today);
  const month = MONTHS[parts(today).m].toLowerCase();
  const last = s.meta.main.lastBackupAt;
  const stat = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
  const word = (n) => plural(n, 'тренировка', 'тренировки', 'тренировок').replace(/^\d+ /, '');
  return `${title('Мой', 'прогресс')}
    ${list.length ? exerciseBlock(ctx, list) : '<section class="glass card"><h2>Пока пусто</h2><p class="muted">График появится после первых отмеченных подходов.</p></section>'}
    <section class="glass stats">${stat(t.week, `${word(t.week)} на этой неделе`)}${stat(t.month, `${word(t.month)} за ${month}`)}
      ${stat(t.planPct === null ? '—' : `${t.planPct}%`, 'плана за месяц')}${stat(durationText(t.monthMs) || '0 мин', `в зале за ${month}`)}</section>
    <section class="glass card-sm"><h2>Резервная копия</h2><small class="muted">Данные хранятся только на этом телефоне. ${last ? `Последняя копия: ${shortDate(last, today)}.` : 'Копий ещё не было.'}</small>
      <div class="chips-row"><button class="chip-btn solid" ${attrs('export')}>Сохранить копию</button><button class="chip-btn" ${attrs('import')}>Восстановить</button>${ctx.hasSafety ? `<button class="chip-btn" ${attrs('undo-import')}>Отменить восстановление</button>` : ''}</div></section>`;
}
