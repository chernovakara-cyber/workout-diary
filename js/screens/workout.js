// Карточки упражнений с таблицей подходов. Одни и те же на «Сегодня» и при исправлении прошлого.
import { esc, icon, attrs } from '../ui.js';
import { planText, repsUnit, doneSets, itemDone, fmt, setText } from '../model.js';

const val = (n) => (n === null ? '' : fmt(n));

function setRow(id, i, j, r, unit) {
  const d = { id, i, j };
  const at = `data-id="${id}" data-i="${i}" data-j="${j}"`;
  return `<div class="set ${r.done ? 'done' : ''}" data-k="${id}-${i}-${j}">
    <span class="set-n">${j + 1}</span>
    <input class="field" data-in="w" ${at} value="${val(r.w)}" inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-label="Вес, подход ${j + 1}">
    <input class="field" data-in="r" ${at} value="${val(r.r)}" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-label="${unit ? `Время, ${unit}` : 'Повторы'}, подход ${j + 1}">
    <button class="tick" ${attrs('tick', d)} aria-pressed="${r.done}" aria-label="${r.done ? 'Снять отметку с подхода' : 'Отметить подход'} ${j + 1}">${icon('check', 18, 2.8)}</button>
  </div>`;
}

export function exerciseCards(x, open) {
  return `<div class="stack-10">${x.items.map((it, i) => {
    const n = doneSets(it);
    const done = itemDone(it);
    const isOpen = open === i;
    const unit = repsUnit(it);
    return `<section class="glass ex ${done ? 'done' : ''}" data-k="${x.id}-${i}">
      <button class="ex-head" ${attrs('toggle', { id: x.id, i })} aria-expanded="${isOpen}">
        <span class="ex-n">${done ? icon('check', 18, 2.6) : i + 1}</span>
        <span class="ex-text"><b>${esc(it.name)}</b><small>${esc(planText(it))}${isOpen || n ? ` · сделано ${n} из ${it.results.length}` : ''}</small></span>
        <span class="ex-chev ${isOpen ? 'open' : ''}">${icon('right', 16)}</span>
      </button>
      ${isOpen ? `<div class="ex-body">
        ${it.note ? `<p class="coach"><b>Тренер: </b>${esc(it.note)}</p>` : ''}
        <div class="set head"><span>№</span><span>Вес, кг</span><span>${unit ? `Время, ${unit}` : 'Повторы'}</span><span></span></div>
        ${it.results.map((r, j) => setRow(x.id, i, j, r, unit)).join('')}
        <div class="row-6"><button class="chip-btn" ${attrs('add-set', { id: x.id, i })}>+ подход</button>
        <button class="chip-btn round" ${attrs('del-set', { id: x.id, i })} aria-label="Убрать последний подход" ${it.results.length < 2 ? 'disabled' : ''}>−</button></div>
        ${done ? `<div class="ex-done"><span>${icon('check', 18, 2.6)}Упражнение сделано</span><button class="chip-btn" ${attrs('ex-reopen', { id: x.id, i })}>Вернуть</button></div>`
    : `<button class="btn-done" ${attrs('ex-done', { id: x.id, i })}>${icon('check', 18, 2.6)}Упражнение сделано</button>`}
      </div>` : ''}
    </section>`;
  }).join('')}</div>`;
}

/** Список без полей: план или фактические подходы. */
export function readOnlyCards(items, withResults) {
  return `<div class="stack-8">${items.map((it) => {
    const sets = withResults ? it.results.filter((r) => r.done) : [];
    return `<section class="glass card-sm"><div class="line"><b>${esc(it.name)}</b><span class="muted nowrap">${esc(planText(it))}</span></div>
      ${!withResults && it.note ? `<small class="muted">${esc(it.note)}</small>` : ''}
      ${sets.length ? `<div class="chips">${sets.map((r) => `<span>${esc(setText(r, repsUnit(it)))}</span>`).join('')}</div>` : ''}
      ${withResults && !sets.length ? '<small class="muted">Не выполнялось</small>' : ''}</section>`;
  }).join('')}</div>`;
}

export const noteCard = (text) => (text ? `<p class="glass-soft note"><b>Тренер: </b>${esc(text)}</p>` : '');
export const workoutLabel = (p) => (p.name ? `Тренировка ${p.no} · ${p.name}` : `Тренировка ${p.no}`);
