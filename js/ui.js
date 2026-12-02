// Мелкие кирпичики интерфейса: экранирование, бережное обновление DOM, листы, подсказки, иконки.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function plural(n, one, few, many) {
  const a = n % 10; const b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
}
export const exercisesText = (n) => plural(n, 'упражнение', 'упражнения', 'упражнений');

export function durationText(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return '';
  const h = Math.floor(min / 60);
  return h ? `${h} ч${min % 60 ? ` ${String(min % 60).padStart(2, '0')} мин` : ''}` : `${min} мин`;
}

// ---------- Иконки ----------
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  paste: 'M9 4h6v3H9zM8 5H6v15h12V5h-2M9 12h6M9 16h4',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-4-4',
  cup: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9 20h6',
  paw: 'M12 12c-3 0-5.5 2.7-5.5 5 0 1.700 1.300 2.500 2.800 2.500 1 0 1.800-.5 2.700-.5s1.700.5 2.700.5c1.500 0 2.800-.8 2.800-2.500 0-2.300-2.500-5-5.500-5zM5 9.500v1.500M9.300 5v2M14.700 5v2M19 9.500v1.500',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  today: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  progress: 'M4 20h16M5 16l4-4 3 3 7-7M15 8h4v4',
};
export const icon = (name, size = 18, width = 2.2) => `<svg class="i i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;

export const title = (bold, light = '', cls = '') => `<h1 class="title ${cls}"><span>${esc(bold)}</span>${light ? `<span class="light">${esc(light)}</span>` : ''}</h1>`;
/** Атрибуты действия: attrs('move', {id}) → data-act="move" data-id="…" */
export const attrs = (act, data = {}) => `data-act="${act}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}`;
export const primary = (label, act, data, ic = 'right') => `<button class="btn-main" ${attrs(act, data)}><span>${esc(label)}</span><span class="btn-dot">${icon(ic)}</span></button>`;
export const secondary = (label, act, data) => `<button class="btn-glass glass" ${attrs(act, data)}>${esc(label)}</button>`;
export const back = (label, href) => `<a class="back glass" href="${esc(href)}">‹ ${esc(label)}</a>`;

// ---------- Обновление DOM без потери фокуса и анимаций ----------
function sameNode(a, b) {
  return a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeType !== 1 || a.getAttribute('data-k') === b.getAttribute('data-k'));
}
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT' && a !== document.activeElement) { const v = b.getAttribute('value') || ''; if (a.value !== v) a.value = v; }
  if (a.nodeName === 'TEXTAREA') { if (a !== document.activeElement && a.value !== b.value) a.value = b.value; return; }
  morphChildren(a, b);
}
function morphChildren(a, b) {
  const next = [...b.childNodes];
  next.forEach((n, i) => {
    const cur = a.childNodes[i];
    if (!cur) a.append(n);
    else if (sameNode(cur, n)) patch(cur, n);
    else cur.replaceWith(n);
  });
  while (a.childNodes.length > next.length) a.lastChild.remove();
}
export function morph(root, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  morphChildren(root, t.content);
}

// ---------- Лист снизу ----------
/** Показывает лист. render(close) → html; возвращает то, что передали в close. */
export function sheet(render, { onAct, onInput, cls = '' } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = `sheet ${cls}`;
    const inner = document.createElement('div');
    inner.className = 'sheet-in';
    d.append(inner);
    const draw = () => morph(inner, render());
    const close = (v) => { d.close(); d.remove(); resolve(v); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(undefined); });
    d.addEventListener('click', (e) => {
      if (e.target === d) { close(undefined); return; }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'close') close(b.dataset.value);
      else onAct?.(b.dataset, { draw, close });
    });
    d.addEventListener('input', (e) => onInput?.(e.target, { draw, close }));
    document.body.append(d);
    draw();
    d.showModal();
  });
}
/** choices: [[значение, подпись, 'main'|'plain']] */
export const ask = (heading, text, choices) => sheet(() => `<h2>${esc(heading)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
  ${choices.map(([v, l, kind]) => `<button class="${kind === 'main' ? 'btn-solid' : 'btn-line'}" ${attrs('close', { value: v })}>${esc(l)}</button>`).join('')}`);

let toastTimer;
export function toast(text, action) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  el.classList.add('on');
  clearTimeout(toastTimer);
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('on'); action.run(); };
  if (!action?.sticky) toastTimer = setTimeout(() => el.classList.remove('on'), 3500);
}
