// Định nghĩa vũ khí dùng chung — máy chủ luôn tự tra bảng này để tính sát
// thương/tốc độ bắn thật, KHÔNG BAO GIỜ tin số liệu client tự gửi lên.
export const WEAPONS = {
  pistol:   { name: "Súng lục",     dmg: 20, cooldown: 150, range: 55, hitRadius: 1.6 },
  rifle:    { name: "Súng trường",  dmg: 13, cooldown: 75,  range: 62, hitRadius: 1.5 },
  shotgun:  { name: "Súng shotgun", dmg: 32, cooldown: 480, range: 20, hitRadius: 3.2 },
};

export const DEFAULT_WEAPON = "pistol";

export function isValidWeapon(id) {
  return Object.prototype.hasOwnProperty.call(WEAPONS, id);
}
