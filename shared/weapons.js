// Арсенал. Порядок важен: индекс оружия ходит по сети.
// gap — секунд между выстрелами, spread — разброс в радианах, reward — деньги за агента.
export const WEAPONS = [
  null,
  { id: 'bite', name: 'Резцы', price: 0, slot: 3, dmg: 100, gap: 0.8, reward: 1500, melee: true, note: 'Бесшумно, вплотную' },
  { id: 'pistol', name: 'Пистолет', price: 0, slot: 2, dmg: 27, gap: 0.2, mag: 12, res: 36, spread: 0.012, reload: 1.6, reward: 300, note: 'Выдаётся бесплатно' },
  { id: 'hand', name: 'Мандариновый орёл', price: 700, slot: 2, dmg: 55, gap: 0.42, mag: 7, res: 21, spread: 0.014, reload: 2, reward: 300, note: 'Два попадания' },
  { id: 'smg', name: 'Трещотка', price: 1250, slot: 1, dmg: 19, gap: 0.075, mag: 30, res: 90, spread: 0.035, reload: 2, reward: 600, auto: true, note: 'Скорострельная, для ближнего боя' },
  { id: 'shotgun', name: 'Дробовик', price: 1100, slot: 1, dmg: 15, gap: 0.9, mag: 6, res: 18, spread: 0.075, pellets: 9, reload: 2.4, reward: 900, note: 'Вблизи хватает одного' },
  { id: 'rifle', name: 'Автомат', price: 2700, slot: 1, dmg: 34, gap: 0.1, mag: 30, res: 90, spread: 0.014, reload: 2.4, reward: 300, auto: true, note: 'Хорош на любой дистанции' },
  { id: 'sniper', name: 'Снайперка', price: 4750, slot: 1, dmg: 115, gap: 1.4, mag: 5, res: 15, spread: 0.001, reload: 3, reward: 100, zoom: true, note: 'Одно попадание, прицел' },
];
export const GEAR = [
  { id: 'vest', name: 'Бронежилет', price: 650, note: 'Держит половину урона' },
  { id: 'silencer', name: 'Глушитель', price: 400, note: 'Выстрел не выдаёт вас всем' },
];
export const weaponIndex = (id) => WEAPONS.findIndex((w) => w && w.id === id);
