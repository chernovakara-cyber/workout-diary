// Экран после «Завершить тренировку»: поздравление, итоги и новые рекорды.
import { esc, attrs, icon, plural } from '../ui.js';
import { doneSets, itemDone, duration, fmt } from '../model.js';
import { lifted, kgText, inUnits } from '../fun.js';
import { newRecords } from '../stats.js';

/** 84 минуты → «1:24» */
export function clock(ms) {
  const min = Math.round(ms / 60000);
  return min ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}` : '—';
}

function recordCard(list) {
  if (!list.length) return '';
  const rows = list.slice(0, 3).map((r) => `<span>${esc(r.name)} · +${fmt(r.gain)} кг</span>`).join('');
  return `<section class="fin-record">${icon('cup', 30, 1.8)}<b>${list.length === 1 ? 'Сегодня новый личный рекорд!' : `Сегодня ${plural(list.length, 'новый личный рекорд', 'новых личных рекорда', 'новых личных рекордов')}!`}</b>
    ${rows}${list.length > 3 ? `<span>и ещё ${list.length - 3}</span>` : ''}</section>`;
}

function weightCard(x, n) {
  const kg = lifted(x);
  const u = inUnits(kg, n);
  return u ? `<button class="fin-weight" ${attrs('unit')} aria-label="Поднято ${kgText(kg)}, это примерно ${u.text}. Сравнить с другим"><span class="emoji" data-k="${u.emoji}">${u.emoji}</span><span><small>Сегодня поднято ${kgText(kg)}</small><b>Это примерно ${u.text}</b></span></button>` : '';
}

export function finishView(s, x, unit = 0) {
  const sets = x.items.reduce((n, i) => n + doneSets(i), 0);
  const total = x.items.length;
  const stat = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
  return `<div class="fin-mark" aria-hidden="true">${'<i></i>'.repeat(8)}<span>${icon('check', 64, 2.6)}</span></div>
    <h2>Ты сделал(а) это!</h2><p>Ещё одна тренировка в копилку.</p>
    <section class="fin-stats">${stat(`${x.items.filter(itemDone).length}/${total}`, total % 10 === 1 && total % 100 !== 11 ? 'Упражнения' : 'Упражнений')}
      ${stat(sets, plural(sets, 'Подход', 'Подхода', 'Подходов').replace(/^\d+ /, ''))}${stat(clock(duration(x)), 'Время')}</section>
    ${weightCard(x, unit)}
    ${recordCard(newRecords(s, x))}
    <p class="fin-quote">Большие изменения складываются из маленьких побед <span class="nowrap">${icon('heart', 17, 1.8)}</span></p>
    <button class="btn-solid" ${attrs('close', { value: 'ok' })}>До следующей тренировки!</button>`;
}
