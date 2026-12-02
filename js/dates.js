// Даты хранятся строками «ГГГГ-ММ-ДД» в местном времени телефона.
const pad = (n) => String(n).padStart(2, '0');

export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parts(key) {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
}

// Полдень по UTC: переход на летнее время не сдвигает дату.
const utc = (key) => { const { y, m, d } = parts(key); return new Date(Date.UTC(y, m, d, 12)); };
const fromUtc = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function isDateKey(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && fromUtc(utc(key)) === key;
}

export function addDays(key, n) {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);

/** 0 — понедельник, 6 — воскресенье. */
export const weekday = (key) => (utc(key).getUTCDay() + 6) % 7;
export const weekStart = (key) => addDays(key, -weekday(key));

export const monthKey = (key) => key.slice(0, 7);
export const monthStart = (month) => `${month}-01`;
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  return fromUtc(d).slice(0, 7);
}
export const monthEnd = (month) => addDays(monthStart(addMonths(month, 1)), -1);

export const dayMonth = (key) => { const p = parts(key); return `${p.d} ${MONTHS_OF[p.m]}`; };
export function shortDate(key, today) {
  const p = parts(key);
  const year = today && parts(today).y !== p.y ? ` ${p.y}` : '';
  return `${p.d} ${MONTHS_SHORT[p.m]}${year}`;
}
