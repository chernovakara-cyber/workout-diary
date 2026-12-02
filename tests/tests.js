import * as M from '../js/model.js';
import * as S from '../js/stats.js';
import * as D from '../js/dates.js';
import * as U from '../js/fun.js';
import { parseProgram } from '../js/parser.js';
import { exportData, importData } from '../js/backup.js';

const out = document.getElementById('out');
let ok = 0; let bad = 0;
function test(name, fn) {
  const li = document.createElement('li');
  try { fn(); ok += 1; li.textContent = `✓ ${name}`; } catch (e) { bad += 1; li.className = 'bad'; li.textContent = `✕ ${name}\n${e.message}`; }
  out.append(li);
}
const eq = (a, b, m = '') => { const [x, y] = [JSON.stringify(a), JSON.stringify(b)]; if (x !== y) throw new Error(`${m}\n получено: ${x}\n ожидалось: ${y}`); };

const T = '2026-12-02'; // среда
const days = (...on) => D.WEEKDAYS_SHORT.map((_, i) => on.includes(i));
const ex = (name, sets = 3, reps = '12') => ({ name, sets, reps, note: '' });
const prog = (n, items = [ex('Жим'), ex('Мост')]) => ({ workouts: Array.from({ length: n }, (_, i) => ({ name: `W${i + 1}`, note: '', items })) });
function make(n, on, items) {
  const s = M.emptyState();
  M.setGymDays(s, T, days(...on));
  M.saveProgram(s, T, prog(n, items));
  return s;
}
const sched = (s, a, b) => Object.values(s.entries).filter((e) => e.date >= a && e.date <= b)
  .sort((x, y) => (x.date + (x.slotDate || 'z') < y.date + (y.slotDate || 'z') ? -1 : 1)).map((e) => `${e.date.slice(5)}:${M.entryPlan(s, e).no}`);
const on = (s, d) => M.entriesOn(s, d)[0];
const log = (s, e, i, j, w, r, at = null) => { M.setResult(s, e.id, i, j, { w, r }); M.toggleSet(s, e.id, i, j, at); };

test('Круг: 4 тренировки по дням Пн Ср Пт', () => {
  eq(sched(make(4, [0, 2, 4]), T, '2026-12-14'), ['12-02:1', '12-04:2', '12-07:3', '12-09:4', '12-11:1', '12-14:2']);
});
test('Перенос: без дублей, остальные на месте, повторная синхронизация ничего не меняет', () => {
  const s = make(4, [0, 2, 4]);
  M.moveEntry(s, T, on(s, '2026-12-04').id, '2026-12-05');
  const want = ['12-02:1', '12-05:2', '12-07:3', '12-09:4'];
  eq(sched(s, T, '2026-12-09'), want);
  M.setGymDays(s, T, days(0, 2, 4));
  eq(sched(s, T, '2026-12-09'), want, 'после пересборки');
  M.syncSchedule(s, T, '2027-04-01');
  eq(sched(s, T, '2026-12-09'), want, 'после продления');
});
test('Смена дней сохраняет перенос и продолжает круг', () => {
  const s = make(4, [0, 2, 4]);
  M.moveEntry(s, T, on(s, '2026-12-04').id, '2026-12-05');
  M.setGymDays(s, T, days(0, 2, 5)); // Пт → Сб, куда тренировка уже перенесена
  eq(sched(s, T, '2026-12-12'), ['12-02:1', '12-05:2', '12-07:3', '12-09:4', '12-12:1']);
});
test('Смена программы с 4 на 5: прошлое цело, будущее новое', () => {
  const s = make(4, [0, 2, 4]);
  log(s, on(s, T), 0, 0, 50, 12);
  const before = JSON.stringify(on(s, T));
  M.syncSchedule(s, '2026-12-05', '2026-12-05'); // пятницу пропустили
  M.saveProgram(s, '2026-12-05', prog(5));
  eq(JSON.stringify(on(s, T)), before);
  eq(M.entryStatus(s, on(s, '2026-12-04'), '2026-12-05'), 'missed');
  eq(sched(s, '2026-12-05', '2026-12-18'), ['12-07:1', '12-09:2', '12-11:3', '12-14:4', '12-16:5', '12-18:1']);
  eq(Object.values(s.programs).map((p) => p.status), ['archived', 'active']);
});
test('Новая программа в день начатой тренировки стартует завтра', () => {
  const s = make(2, [2, 3]);
  log(s, on(s, T), 0, 0, 50, 12);
  M.saveProgram(s, T, prog(3));
  eq(M.entriesOn(s, T).length, 1);
  eq(sched(s, '2026-12-03', '2026-12-03'), ['12-03:1']);
});
test('Правка программы не меняет начатые и прошедшие тренировки', () => {
  const s = make(2, [0, 2, 4]);
  log(s, on(s, T), 0, 0, 50, 12);
  const p = M.activeProgram(s);
  const edit = (w, today) => M.saveWorkout(s, today, p.id, p.workouts[w].id, { name: 'Другое', note: '', items: [ex('Присед')] });
  edit(0, T);
  eq(M.viewSession(s, on(s, T)).items.map((i) => i.name), ['Жим', 'Мост']);
  eq(M.entryPlan(s, on(s, '2026-12-07')).items.map((i) => i.name), ['Присед'], 'будущая обновилась');
  edit(1, '2026-12-05'); // 4 декабря уже пропущено
  eq(M.entryPlan(s, on(s, '2026-12-04')).items.map((i) => i.name), ['Жим', 'Мост'], 'пропущенная заморожена');
});
test('Удаление и добавление тренировки перестраивают будущее', () => {
  const s = make(3, [0, 2, 4]);
  log(s, on(s, T), 0, 0, 1, 1);
  const p = M.activeProgram(s);
  M.changeWorkouts(s, T, p.id, (ws) => ws.filter((w) => w.name !== 'W2'));
  eq(Object.values(s.entries).filter((e) => e.date > T).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3).map((e) => M.entryPlan(s, e).name), ['W3', 'W1', 'W3']);
  M.changeWorkouts(s, T, p.id, () => []);
  eq(Object.values(s.entries).length, 1);
});
test('Пустая сессия не сохраняется, лишний подход не меняет программу', () => {
  const s = make(1, [2]);
  const e = on(s, T);
  M.setResult(s, e.id, 0, 0, { w: 12.5 });
  eq(!!s.sessions[e.id], true);
  M.setResult(s, e.id, 0, 0, { w: null });
  eq(!!s.sessions[e.id], false);
  M.addSet(s, e.id, 0);
  eq(s.sessions[e.id].items[0].results.length, 4);
  eq(M.activeProgram(s).workouts[0].items[0].sets, 3);
});
test('Повторы из плана', () => {
  const f = (reps) => [0, 1, 2, 3].map((j) => M.plannedReps({ reps }, j));
  eq([f('12'), f('10–12'), f('12–10–8'), f('12/10/8/6'), f('40 сек'), f('до отказа'), f('')],
    [[12, 12, 12, 12], [10, 10, 10, 10], [12, 10, 8, 8], [12, 10, 8, 6], [40, 40, 40, 40], [null, null, null, null], [null, null, null, null]]);
});
test('Подставленные повторы — ещё не результат', () => {
  const s = make(1, [2]);
  const e = on(s, T);
  eq([M.viewSession(s, e).items[0].results.map((r) => r.r), !!s.sessions[e.id], M.isDone(M.viewSession(s, e))], [[12, 12, 12], false, false]);
  M.addSet(s, e.id, 0);
  eq(s.sessions[e.id].items[0].results[3].r, 12);
  M.removeSet(s, e.id, 0);
  eq(!!s.sessions[e.id], false);
});
test('«Упражнение сделано»: все подходы, только отмеченные, возврат', () => {
  const s = make(1, [2]);
  const e = on(s, T);
  const it = () => M.viewSession(s, e).items[0];
  M.completeItem(s, e.id, 0, 5);
  eq([M.itemDone(it()), M.doneSets(it())], [true, 3]);
  M.reopenItem(s, e.id, 0);
  eq([M.itemDone(it()), !!s.sessions[e.id]], [false, false]);
  M.toggleSet(s, e.id, 0, 0, 5);
  M.closeItem(s, e.id, 0);
  eq([M.itemDone(it()), M.doneSets(it())], [true, 1]);
  eq(importData(JSON.stringify(exportData(s))).sessions[e.id].items[0].closed, true);
  M.reopenItem(s, e.id, 0);
  eq([M.itemDone(it()), M.doneSets(it())], [false, 1]);
  M.closeItem(s, e.id, 0);
  M.toggleSet(s, e.id, 0, 0, 5);
  eq(M.itemDone(it()), false, 'сняли галочку — снова в работе');
});
test('Начатая в старой версии тренировка получает повторы один раз', () => {
  const s = make(1, [2]);
  const e = on(s, T);
  M.setResult(s, e.id, 0, 0, { w: 50, r: null });
  M.fillPlannedReps(s, T);
  eq(s.sessions[e.id].items[0].results[0], { w: 50, r: 12, done: false, at: null });
  M.setResult(s, e.id, 0, 0, { r: null });
  M.fillPlannedReps(s, T);
  eq(s.sessions[e.id].items[0].results[0].r, null);
});
test('Длительность: от первой до последней галочки, правка задним числом не влияет', () => {
  const s = make(1, [2]);
  const e = on(s, T);
  log(s, e, 0, 0, 10, 12, 1000);
  log(s, e, 0, 1, 10, 12, 61000);
  log(s, e, 0, 2, 10, 12, null);
  eq(M.duration(s.sessions[e.id]), 60000);
  eq(M.itemDone(s.sessions[e.id].items[0]), true);
});
test('Прогресс: только отмеченные подходы, максимум за тренировку, пересчёт после правки', () => {
  const s = make(1, [2, 4]);
  const a = on(s, T); const b = on(s, '2026-12-04');
  log(s, a, 0, 0, 60, 12); log(s, a, 0, 1, 62.5, 8);
  M.setResult(s, a.id, 0, 2, { w: 100, r: 1 });
  log(s, b, 0, 0, 70, 10);
  const id = M.findExercise(s, 'жим').id;
  let g = S.progress(s, id, '1m', '2026-12-05');
  eq([g.pts.map((p) => p.w), g.gain, g.gainPct, g.record.w], [[62.5, 70], 7.5, 12, 70]);
  M.setResult(s, b.id, 0, 0, { w: 55 });
  g = S.progress(s, id, '1m', '2026-12-05');
  eq([g.gain, g.gainPct, g.record.w], [-7.5, -12, 62.5]);
});
test('Процент не считается от нуля и по одной точке; вес 0 и пустой вес различаются', () => {
  const s = make(1, [2, 4]);
  const a = on(s, T); const b = on(s, '2026-12-04');
  const id = M.findExercise(s, 'Жим').id;
  log(s, a, 0, 0, null, 12);
  eq(S.series(s, id).length, 0);
  log(s, a, 0, 1, 0, 12);
  eq(S.progress(s, id, 'all', T).gain, null);
  log(s, b, 0, 0, 5, 12);
  const g = S.progress(s, id, 'all', '2026-12-04');
  eq([g.gain, g.gainPct], [5, null]);
});
test('Упражнение вернулось в новой программе — история продолжается', () => {
  const s = make(1, [2]);
  log(s, on(s, T), 1, 0, 80, 12);
  const id = M.findExercise(s, 'Мост').id;
  M.saveProgram(s, '2026-12-03', prog(1, [ex('Присед')]));
  M.saveProgram(s, '2027-01-05', prog(1, [ex('  МОСТ ')]));
  const e = on(s, '2027-01-06');
  log(s, e, 0, 0, 85, 12);
  eq(S.series(s, id).map((p) => p.w), [80, 85]);
});
test('Переименование: выбор «то же» хранит историю, «другое» создаёт новое', () => {
  const s = make(1, [2]);
  log(s, on(s, T), 0, 0, 80, 12);
  const id = M.findExercise(s, 'Жим').id;
  eq([M.needsRenameChoice(s, id, 'Жим ногами'), M.needsRenameChoice(s, id, 'Мост'), M.needsRenameChoice(s, id, 'ЖИМ')], [true, false, false]);
  const p = M.activeProgram(s);
  const save = (name, rename) => M.saveWorkout(s, T, p.id, p.workouts[0].id, { name: '', note: '', items: [{ ...ex(name), exerciseId: id, rename }] });
  save('Жим ногами', true);
  eq(s.exercises[id].name, 'Жим ногами');
  save('Тяга', false);
  eq([s.exercises[id].name, M.findExercise(s, 'Тяга').id !== id], ['Жим ногами', true]);
});
test('Статистика: частичная — выполненная, пропуск снижает процент, лишняя не влияет', () => {
  const s = make(2, [2, 4]);
  log(s, on(s, T), 0, 0, 10, 10, 1000);
  M.syncSchedule(s, '2026-12-05', '2026-12-05');
  eq(S.summary(s, '2026-12-05'), { week: 1, month: 1, planPct: 50, monthMs: 0 });
  const x = M.addExtra(s, '2026-12-05', M.activeProgram(s).workouts[0].id, '2026-12-05');
  log(s, x, 0, 0, 10, 10);
  eq([S.summary(s, '2026-12-05').planPct, S.summary(s, '2026-12-05').month], [50, 2]);
});
test('Пропущенную перенесли вперёд и сменили программу: пропуск остался в истории', () => {
  const s = make(2, [2, 4]);
  M.syncSchedule(s, '2026-12-03', '2026-12-03');
  M.moveEntry(s, '2026-12-03', on(s, T).id, '2026-12-06');
  eq(M.entriesOn(s, T).length, 0);
  M.saveProgram(s, '2026-12-03', prog(1));
  eq([M.entriesOn(s, T).length, M.entriesOn(s, '2026-12-06').length], [1, 0]);
});
test('Тренировка через полночь остаётся на «Сегодня»', () => {
  const s = make(1, [2]);
  const at = Date.now();
  log(s, on(s, T), 0, 0, 10, 10, at);
  eq([M.trainingDay(s, '2026-12-03', at + 6e5), M.trainingDay(s, '2026-12-03', at + 9e6)], [T, '2026-12-03']);
});
test('Ввод веса', () => {
  eq(['12,5', '12.5', '12,', '', '0', 'abc', '1,2,3'].map(M.parseWeight), [12.5, 12.5, 12, null, 0, null, null]);
});
test('Даты: високосный год и границы', () => {
  eq([D.addDays('2028-02-28', 1), D.addMonths('2026-12', 1), D.monthEnd('2027-02'), D.weekday(T), S.periodStart('1m', '2027-03-31')], ['2028-02-29', '2027-01', '2027-02-28', 2, '2027-02-28']);
});
test('Другая тренировка сегодня: обмен днями, возврат, начатая остаётся, без дублей', () => {
  const s = make(4, [0, 2, 4]);
  const w = (n) => M.activeProgram(s).workouts[n - 1].id;
  const a = on(s, T);
  const r = M.switchWorkout(s, T, a.id, w(3));
  eq([r.kind, r.date], ['swapped', '2026-12-07']);
  const want = ['12-04:2', '12-07:1', '12-09:4', '12-11:1'];
  eq(sched(s, T, '2026-12-11').sort(), ['12-02:3', ...want], 'обмен');
  M.setGymDays(s, T, days(0, 2, 4));
  eq(sched(s, T, '2026-12-11').sort(), ['12-02:3', ...want], 'после пересборки');
  M.switchWorkout(s, T, r.id, w(1));
  eq(sched(s, T, '2026-12-11'), ['12-02:1', '12-04:2', '12-07:3', '12-09:4', '12-11:1'], 'возврат');
  log(s, a, 0, 0, 50, 12);
  eq(M.switchWorkout(s, T, a.id, w(2)).kind, 'added');
  eq(sched(s, T, '2026-12-07').sort(), ['12-02:1', '12-02:2', '12-07:3'], 'начатая на месте');
  eq(s.sessions[a.id].items[0].results[0].w, 50);
  eq(M.switchWorkout(s, T, a.id, w(2)).kind, 'here');
  const x = M.addExtra(s, T, w(4), '2026-12-03');
  eq([M.switchWorkout(s, T, x.id, w(3)).kind, sched(s, '2026-12-03', '2026-12-03')], ['replaced', ['12-03:3']]);
});
test('Поднятый вес: только отмеченное, планка без умножения на секунды, склонения', () => {
  const s = make(1, [0, 2, 4], [ex('Жим'), ex('Планка', 3, '40 сек'), ex('Без веса')]);
  const a = on(s, T);
  log(s, a, 0, 0, 50, 12); log(s, a, 0, 1, 52.5, 10); log(s, a, 1, 0, 10, 40); log(s, a, 2, 0, null, 15);
  M.setResult(s, a.id, 0, 2, { w: 100, r: 10 });
  eq(U.lifted(s.sessions[a.id]), 1135);
  eq(U.kgText(12400), '12\u00a0400 кг');
  eq([U.inUnits(4200).text, U.inUnits(105).text, U.inUnits(10).text, U.inUnits(12).text], ['840 котов', '21 кот', '2 кота', '2,4 кота']);
  eq(U.inUnits(0), null);
  for (const p of ['crested', 'cat', 'lamb', 'maltipoo', 'bull', 'bear']) for (const m of ['go', 'rest', 'done']) if (!U.phrase(p, m, T, 5)) throw new Error(p + m);
});
test('Новые рекорды: только вес выше прошлых, первый раз не считается', () => {
  const s = make(1, [0, 2, 4], [ex('Жим'), ex('Мост'), ex('Тяга'), ex('Присед')]);
  const [a, b] = [on(s, T), on(s, '2026-12-04')];
  log(s, a, 0, 0, 50, 12); log(s, a, 1, 0, 40, 12); log(s, a, 3, 0, 60, 12);
  eq(S.newRecords(s, s.sessions[a.id]), [], 'первая тренировка');
  log(s, b, 0, 0, 52.5, 8); log(s, b, 0, 1, 55, 6); log(s, b, 1, 0, 40, 15); log(s, b, 2, 0, 30, 10); log(s, b, 3, 0, 62.5, 5);
  M.setResult(s, b.id, 1, 1, { w: 90 }); // без галочки
  eq(S.newRecords(s, s.sessions[b.id]).map((r) => [r.name, r.gain]), [['Жим', 5], ['Присед', 2.5]]);
});
test('Копия: экспорт → импорт без потерь, чужие и битые файлы отклоняются', () => {
  const s = make(3, [0, 2, 4]);
  log(s, on(s, T), 0, 0, 12.5, 12, 5000);
  const file = JSON.stringify(exportData(s));
  const back = importData(file);
  for (const st of M.STORES) eq(back[st], s[st], st);
  const broken = [(o) => { o.format = 'x'; }, (o) => { o.version = 9; }, (o) => { delete o.sessions; }, (o) => { o.sessions[0].items[0].results[0].w = '<b>'; }, (o) => { o.exercises = []; }, (o) => { o.entries[0].date = '2026-02-31'; }];
  broken.forEach((f, i) => {
    const o = JSON.parse(file); f(o);
    let threw = false; try { importData(JSON.stringify(o)); } catch { threw = true; }
    eq(threw, true, `вариант ${i}`);
  });
});

// ---------- Распознавание ----------
const rows = (t) => parseProgram(t).workouts.map((w) => [w.name, ...w.items.map((i) => `${i.name}|${i.sets}|${i.reps}|${i.note}`), ...w.unknown.map((u) => `?${u.text}`)]);
const one = (t) => { const w = parseProgram(t).workouts[0]; const i = w.items[0]; return i ? `${i.name}|${i.sets}|${i.reps}|${i.note}` : `?${w.unknown[0].text}`; };

test('Пример из макета', () => {
  eq(rows('Тренировка 1 (ноги, ягодицы)\n1. Ягодичный мост 4х12, пауза вверху 1 сек\n2. Румынская тяга 3х10\n5. Отведение ног 3 подхода\nРастяжка 10 мин по самочувствию\n\nТренировка 2 (верх)\n1. Тяга верхнего блока 4х10-12\n3. Гиперэкстензия 3х15'), [
    ['Ноги, ягодицы', 'Ягодичный мост|4|12|пауза вверху 1 сек', 'Румынская тяга|3|10|', 'Отведение ног|3||', '?Растяжка 10 мин по самочувствию'],
    ['Верх', 'Тяга верхнего блока|4|10–12|', 'Гиперэкстензия|3|15|'],
  ]);
});
for (const [t, want] of [
  ['Жим ногами 4 x 12', 'Жим ногами|4|12|'],
  ['Жим ногами — 4×10–12 (ноги выше)', 'Жим ногами|4|10–12|ноги выше'],
  ['1) Присед: 3 подхода по 12 повторений', 'Присед|3|12|'],
  ['- Присед 12 повторений 3 подхода', 'Присед|3|12|'],
  ['• Планка 3х40 сек', 'Планка|3|40 сек|'],
  ['Планка 3 подхода по 1 минуте', 'Планка|3|1 минуте|'],
  ['Выпады 3х12 на каждую ногу', 'Выпады|3|12|на каждую ногу'],
  ['Отжимания 3 подхода до отказа', 'Отжимания|3|до отказа|'],
  ['Отжимания 3хмакс', 'Отжимания|3|макс|'],
  ['Жим 4х12-10-8-6', 'Жим|4|12–10–8–6|'],
  ['Жим 4х12/10/8/6', 'Жим|4|12/10/8/6|'],
  ['Жим лёжа 4х8 50 кг', 'Жим лёжа|4|8|50 кг'],
  ['Тяга 3 по 15', 'Тяга|3|15|'],
  ['4х12 Ягодичный мост', 'Ягодичный мост|4|12|'],
  ['3️⃣ Сгибание ног 3х15', 'Сгибание ног|3|15|'],
  ['2. Скручивания 20 раз', 'Скручивания|null|20|'],
  ['7. Гиперэкстензия', 'Гиперэкстензия|null||'],
  ['Жим под углом 45° 3х12', 'Жим под углом 45°|3|12|'],
  ['Привет! Как дела?', '?Привет! Как дела?'],
]) test(`«${t}»`, () => eq(one(t), want));
test('Схема на следующей строке и комментарий под упражнением', () => {
  eq(rows('День 1\nЯгодичный мост\n4 подхода по 12 повторений\n(пауза вверху)\nЖим ногами\n3х15'), [['', 'Ягодичный мост|4|12|пауза вверху', 'Жим ногами|3|15|']]);
});
test('Заголовки разных видов', () => {
  eq(rows('Привет, новая программа!\n\nПонедельник — ноги\nПрисед 3х10\n\n2 тренировка: верх\nЖим 3х10\n\n🔥 День 3. Спина\nТяга 3х10\n\nДень ягодиц\nМост 3х10\n\nРуки:\nБицепс 3х10').map((w) => [w[0], w.length]),
    [['Понедельник — ноги', 3], ['Верх', 2], ['Спина', 2], ['День ягодиц', 2], ['Руки', 2]]);
});
test('Ни одна строка не теряется', () => {
  const t = 'Вступление\nТренировка 1\nРазминка\n1. Присед 3х10\nСуперсет:\nЖим 3х12\nОтдых 60 сек\nЗаминка';
  const flat = JSON.stringify(rows(t));
  for (const w of ['Вступление', 'Разминка', 'Присед', 'Суперсет', 'Жим', 'Отдых 60 сек', 'Заминка']) if (!flat.includes(w)) throw new Error(`потеряно: ${w}`);
});

document.getElementById('sum').textContent = `Пройдено ${ok}, ошибок ${bad}`;
