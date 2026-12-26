// Режимы и серверы. b - основа правил: round (заряд), storm (захват точек), dm (возрождение)
export const MODES = {
  comp: { n: 'Соревновательный', d: 'Заряд, до 13 побед. Первый раунд с пистолетами, деньги зарабатываете сами', b: 'round', size: 5, win: 13, half: 12, money: 800, buy: 14, round: 110, pay: [3250, 1500, 500] },
  casual: { n: 'Обычный', d: 'Заряд, до 7 побед. Денег сразу хватает на любое оружие', b: 'round', size: 5, win: 7, half: 6 },
  storm: { n: 'Штурм', d: 'Одни захватывают три точки по очереди, другие держат. Потом меняетесь', b: 'storm', size: 5, round: 170 },
  dm: { n: 'Бой насмерть', d: 'Каждый сам за себя, до 30 убийств. Оружие бесплатно', b: 'dm', ffa: 1, size: 5, goal: 30, time: 600 },
  tdm: { n: 'Командный бой', d: 'Команда на команду, до 40 убийств. Оружие бесплатно', b: 'dm', size: 5, goal: 40, time: 480 },
  race: { n: 'Гонка вооружений', d: 'За каждое убийство новое оружие. Победит тот, кто добьёт последнего ножом', b: 'dm', ffa: 1, race: 1, nobuy: 1, size: 5, time: 900 },
  awp: { n: 'Только АВП', d: 'Две команды снайперов, до 40 убийств', b: 'dm', only: 'awp', nobuy: 1, size: 5, goal: 40, time: 480 },
  duo: { n: 'Напарники', d: 'Двое на двое, одна площадка, до 8 побед', b: 'round', size: 2, win: 8, half: 7, money: 4000, sites: [0], round: 90 },
  head: { n: 'Только в голову', d: 'Урон проходит только в голову. Каждый сам за себя, до 20 убийств', b: 'dm', ffa: 1, head: 1, size: 5, goal: 20, time: 600 },
  knife: { n: 'Ножи', d: 'Только ножи, каждый сам за себя, до 20 убийств', b: 'dm', ffa: 1, only: 'knife', nobuy: 1, size: 4, goal: 20, time: 480 },
  train: { n: 'Тренировка', d: 'Боты не стреляют, патроны не кончаются, видно урон и точность', b: 'dm', train: 1, size: 6, resp: 1.4 },
};
export const MK = Object.keys(MODES); for (const k of MK) MODES[k].id = k;
export const LADDER = ['smg', 'shotgun', 'carbine', 'rifle', 'lmg', 'dmr', 'sniper', 'awp', 'hpistol', 'pistol', 'knife']; // гонка вооружений
export const ZONES = [{ n: '1', w: 'центр', x: 0, z: 1, r: 5 }, { n: '2', w: 'площадка A', x: 24.6, z: -17.5, r: 5 }, { n: '3', w: 'площадка Б', x: -23.4, z: -19.5, r: 4.8 }];
export const BOTS = { easy: 'лёгкие боты', mid: 'обычные боты', hard: 'сильные боты' };
const cnt = {}; // постоянные серверы: код комнаты не меняется, поэтому друзья на одном сервере встречаются сами
export const SERVERS = [['comp', 'mid'], ['comp', 'hard'], ['casual', 'easy'], ['casual', 'mid'], ['casual', 'hard'], ['storm', 'mid'], ['storm', 'hard'], ['dm', 'easy'], ['dm', 'mid'], ['dm', 'hard'], ['tdm', 'mid'], ['tdm', 'hard'], ['race', 'mid'], ['race', 'hard'], ['awp', 'mid'], ['awp', 'hard'], ['duo', 'mid'], ['duo', 'hard'], ['head', 'mid'], ['knife', 'mid'], ['train', 'easy']].map(([m, d], i) => ({ m, d, c: 's' + String(i).padStart(2, '0'), i: cnt[m] = (cnt[m] || 0) + 1 }));
