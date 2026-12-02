// Зверёк на экране «Сегодня». Картинки без фона лежат в img/pets и кэшируются в sw.js.
import { esc, attrs, icon } from './ui.js';

const PETS = [
  ['cat', 'Мяускул'], ['lamb', 'Ягнодица'], ['maltipoo', 'Мальтипамп'],
  ['bull', 'Быцепс'], ['crested', 'ДИНАСТИЯЯЯЯЯ'], ['bear', 'Мишца'],
];
const img = (id) => `<img src="img/pets/${id}.webp" alt="" draggable="false">`;

export const hasPet = (id) => PETS.some((p) => p[0] === id);
/** Зверёк внутри карточки: стоит на ней и выглядывает вверх, к дате. */
export function petFigure(id) {
  const pet = PETS.find((p) => p[0] === id);
  return pet ? `<button class="pet" data-k="pet-${id}" ${attrs('pet')} aria-label="${esc(pet[1])}. Поменять зверька">${img(id)}</button>` : '';
}
export const petAdd = () => `<button class="pet-add glass" data-k="pet-none" ${attrs('pet')}>${icon('paw', 24, 1.8)}<span>Выбрать зверька</span></button>`;

export const petPicker = (current) => `<h2>Твой зверёк</h2><div class="pets">${PETS.map(([id, name]) => `<button ${attrs('close', { value: id })} aria-pressed="${id === current}">${img(id)}<span class="${/\S{12}/.test(name) ? 'tight' : ''}">${esc(name)}</span></button>`).join('')}</div>
  ${hasPet(current) ? `<button class="btn-line" ${attrs('close', { value: 'none' })}>Без зверька</button>` : ''}`;
