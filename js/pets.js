// Зверёк на экране «Сегодня». Картинки без фона лежат в img/pets и кэшируются в sw.js.
import { esc, attrs, icon } from './ui.js';

const PETS = [
  ['selfie', 'Котик с селфи'], ['pink', 'Котик в розовом'], ['ginger', 'Рыжий качок'],
  ['dog', 'Пёс-качок'], ['crested', 'ДИНАСТИЯЯЯЯЯ'], ['bench', 'Кот со штангой'],
];
const img = (id) => `<img src="img/pets/${id}.webp" alt="" draggable="false">`;

export function petButton(id) {
  const pet = PETS.find((p) => p[0] === id);
  return pet
    ? `<button class="pet" data-k="pet-${id}" ${attrs('pet')} aria-label="${esc(pet[1])}. Поменять зверька">${img(id)}</button>`
    : `<button class="pet-add glass" data-k="pet-none" ${attrs('pet')}>${icon('paw', 24, 1.8)}<span>Выбрать зверька</span></button>`;
}

export const petPicker = (current) => `<h2>Твой зверёк</h2><div class="pets">${PETS.map(([id, name]) => `<button ${attrs('close', { value: id })} aria-pressed="${id === current}">${img(id)}<span class="${/\S{12}/.test(name) ? 'tight' : ''}">${esc(name)}</span></button>`).join('')}</div>
  ${current ? `<button class="btn-line" ${attrs('close', { value: 'none' })}>Без зверька</button>` : ''}`;
