// Распознавание программы из сообщения тренера.
// Правило: недостающее не выдумывать, непонятое не терять.
import { cleanName, cleanReps, parseSets } from './model.js';

const NUM = '\\d{1,3}';
const RANGE = `${NUM}(?:\\s*[-–—]\\s*${NUM})*`;
const UNIT = '(?:\\s*(?:секунд[аыу]?|сек|минут[аыуе]?|мин|sec|min)(?![а-яёa-z])\\.?|\\s*с(?![а-яёa-z/])\\.?|["”″])?';
const FAIL = '(?:до\\s+отказа|отказ|макс(?:имум)?|max)(?![а-яёa-z])';
const REPS_WORD = '(?:\\s*(?:повторени[йяе]|повторов|повтора|повтор|повт|раза|раз|reps?)(?![а-яёa-z])\\.?)?';
const REPS = `(${FAIL}|${RANGE}(?:[,/]${NUM}(?!\\d|\\s*(?:кг|kg)))*${UNIT})${REPS_WORD}`;
const SETS_WORD = '(?:подход(?:а|ов)?|подх\\.?|сет(?:а|ов)?|круг(?:а|ов)?|sets?)(?![а-яёa-z])';
const START = '(?<![\\dа-яёa-z.,])';
const END = '(?![\\da-zа-яё])';

const SCHEMES = [
  // 4х12, 4 × 10–12, 3*40 сек, 4 подхода х 12
  { re: new RegExp(`${START}(\\d{1,2})\\s*(?:${SETS_WORD})?\\s*[xх×*✕]\\s*${REPS}${END}`, 'i'), sets: 1, reps: 2 },
  // 3 подхода по 12 повторений, 3 подхода до отказа
  { re: new RegExp(`${START}(\\d{1,2})\\s*${SETS_WORD}\\s*(?:по|на|[-–—:,])?\\s*${REPS}${END}`, 'i'), sets: 1, reps: 2 },
  // 12 повторений, 3 подхода
  { re: new RegExp(`${START}(${RANGE})\\s*(?:повтор[а-яё]*|раз|раза)\\s*[,;–—-]?\\s*(?:по\\s+)?(\\d{1,2})\\s*${SETS_WORD}`, 'i'), sets: 2, reps: 1 },
  // 3 по 12, 3 на 12
  { re: new RegExp(`${START}(\\d{1,2})\\s+(?:по|на)\\s+${REPS}${END}`, 'i'), sets: 1, reps: 2 },
  // только подходы
  { re: new RegExp(`${START}(\\d{1,2})\\s*${SETS_WORD}`, 'i'), sets: 1 },
  // только повторы
  { re: new RegExp(`${START}(${RANGE})\\s*(?:повторени[йяе]|повторов|повтора|повтор|раз|раза)(?![а-яёa-z])`, 'i'), reps: 1 },
];

const WEEKDAY = /^(?:понедельник|вторник|среда|четверг|пятница|суббота|воскресенье|пн|вт|ср|чт|пт|сб|вс)(?![а-яё])/i;
const HEADING = /^(?:(?:тренировка|день|занятие|workout|day)\s*(?:№|#)?\s*(?:\d{1,2}|[a-zа-я])?(?![\da-zа-яё])|\d{1,2}\s*[-–]?\s*(?:я|й|ый|ая|ой)?\s*(?:тренировка|день|занятие)(?![а-яё]))/i;
const MARKER = /^\s*(?:(\d{1,2})\s*(?:[.)]|️?⃣)\s*(?!\d)|[-–—•·▪▫◦●*➖✅🔹🔸]️?\s+)/u;

const trimEdges = (t) => cleanName(t)
  .replace(/^[\s,;:.–—-]+/, '').replace(/[\s,;:–—-]+$/, '')
  .replace(/^\(([^()]*)\)\.?$/, '$1').trim();
const trimName = (t) => cleanName(t).replace(/^[\s,;:.–—-]+/, '').replace(/[\s,;:(–—-]+$/, '').trim();

export function parseScheme(text) {
  for (const { re, sets, reps } of SCHEMES) {
    const m = re.exec(text);
    if (!m) continue;
    return {
      before: text.slice(0, m.index), after: text.slice(m.index + m[0].length),
      sets: sets ? parseSets(m[sets]) : null,
      reps: reps ? cleanReps(m[reps].toLowerCase()).replace(/(\d)["”″]/, '$1 сек') : '',
    };
  }
  return null;
}

function heading(line, scheme) {
  if (scheme) return null;
  const bare = line.replace(/^[^\p{L}\d]+/u, '').replace(/[*_]+/g, '').trim();
  if (WEEKDAY.test(bare)) return { name: bare.replace(/[:.\s]+$/, '') };
  if (/^день\s+[а-яё]{2,}[а-яё ,]*:?$/i.test(bare)) return { name: bare.replace(/:$/, '') }; // «День ног»
  const m = HEADING.exec(bare);
  if (m) return { name: capital(trimEdges(bare.slice(m[0].length).replace(/^\s*\(([^()]*)\)\s*:?\s*$/, '$1'))) };
  return null;
}
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** → { source, workouts: [{ name, note, items: [{name, sets, reps, note}], unknown: [{text, after}] }] } */
export function parseProgram(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/ /g, ' ').trim());
  const workouts = [];
  let cur = null;
  let early = []; // непонятое до первой тренировки
  let pending = null; // строка-название, для которой схема может стоять на следующей строке
  let gap = false;

  const open = (name) => {
    cur = { name, note: '', items: [], unknown: early.map((t) => ({ text: t, after: -1 })) };
    early = [];
    workouts.push(cur);
  };
  const add = (item) => { if (!cur) open(''); cur.items.push({ name: '', sets: null, reps: '', note: '', ...item }); };
  const unknown = (t) => { if (cur) cur.unknown.push({ text: t, after: cur.items.length - 1 }); else early.push(t); };
  const flush = () => {
    if (!pending) return;
    if (pending.numbered) add({ name: trimName(pending.text) }); else unknown(pending.raw);
    pending = null;
  };

  lines.forEach((raw, n) => {
    if (!raw) { gap = true; return; }
    const marker = MARKER.exec(raw);
    const body = marker ? raw.slice(marker[0].length) : raw;
    const scheme = parseScheme(body);
    const afterGap = gap;
    gap = false;

    const head = heading(raw, scheme);
    if (head) { flush(); open(head.name); return; }

    if (scheme) {
      const name = trimName(scheme.before);
      const rest = trimEdges(scheme.after);
      if (name) {
        flush();
        add({ name, sets: scheme.sets, reps: scheme.reps, note: rest });
        return;
      }
      // Схема в начале строки: относится к названию строкой выше или стоит перед своим.
      if (pending && (!rest || !/^\s*[A-ZА-ЯЁ]/.test(scheme.after))) {
        add({ name: trimName(pending.text), sets: scheme.sets, reps: scheme.reps, note: rest });
        pending = null;
        return;
      }
      flush();
      if (rest) add({ name: capital(rest), sets: scheme.sets, reps: scheme.reps }); else unknown(raw);
      return;
    }

    // «Ноги:» после пустой строки или в самом начале — заголовок, если дальше идёт упражнение.
    const next = lines.slice(n + 1).find(Boolean) || '';
    if (!marker && /^[^\d]{2,60}:$/.test(raw) && (afterGap || !cur) && (MARKER.test(next) || parseScheme(next))) {
      flush();
      open(raw.slice(0, -1).trim());
      return;
    }

    const note = /^(?:комментарий|примечание|техника)\s*[:–—-]\s*(.+)$/i.exec(body) || /^\((.+)\)$/.exec(raw);
    if (note && (pending || (cur && cur.items.length))) {
      if (pending) pending.numbered = true;
      flush();
      const item = cur.items[cur.items.length - 1];
      item.note = [item.note, note[1].trim()].filter(Boolean).join('. ');
      return;
    }

    flush();
    pending = { text: body, raw, numbered: !!(marker && marker[1]) };
  });
  flush();
  if (early.length) open('');
  return { source: String(text), workouts };
}

export const itemIncomplete = (i) => !parseSets(i.sets) || !cleanReps(i.reps);
