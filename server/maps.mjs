// Danh sách bản đồ — mỗi bản đồ chỉ khác nhau ở cách bố trí vật cản,
// đấu trường (biên, điểm xuất phát, vật lý) vẫn dùng chung.
export const MAPS = {
  arena: {
    name: "Đấu Trường",
    obstacles: [
      { x: 0, z: 0, w: 9, d: 9, kind: "bunker" },
      { x: -14, z: 8, w: 6, d: 6, kind: "crate" },
      { x: 14, z: -8, w: 6, d: 6, kind: "crate" },
      { x: -14, z: -8, w: 6, d: 6, kind: "crate" },
      { x: 14, z: 8, w: 6, d: 6, kind: "crate" },
      { x: -22, z: -18, w: 10, d: 3, kind: "wall" },
      { x: 22, z: 18, w: 10, d: 3, kind: "wall" },
      { x: -10, z: -28, w: 3, d: 10, kind: "wall" },
      { x: 10, z: 28, w: 3, d: 10, kind: "wall" },
      { x: -30, z: 6, w: 4, d: 4, kind: "crate" },
      { x: 30, z: -6, w: 4, d: 4, kind: "crate" },
      { x: 6, z: -30, w: 4, d: 4, kind: "crate" },
      { x: -6, z: 30, w: 4, d: 4, kind: "crate" },
      { x: -26, z: -26, w: 7, d: 7, kind: "bunker" },
      { x: 26, z: 26, w: 7, d: 7, kind: "bunker" },
    ],
  },

  crossroads: {
    name: "Ngã Tư",
    obstacles: [
      // 4 khối lớn án ngữ 4 góc, chừa lại 2 hành lang chính cắt chữ thập giữa bản đồ
      { x: -20, z: -20, w: 16, d: 16, kind: "bunker" },
      { x: 20, z: -20, w: 16, d: 16, kind: "bunker" },
      { x: -20, z: 20, w: 16, d: 16, kind: "bunker" },
      { x: 20, z: 20, w: 16, d: 16, kind: "bunker" },
      // Khối nhỏ giữa ngã tư để không bị bắn tỉa xuyên suốt cả 2 trục
      { x: 0, z: 0, w: 4, d: 4, kind: "crate" },
      { x: 0, z: -14, w: 3, d: 3, kind: "crate" },
      { x: 0, z: 14, w: 3, d: 3, kind: "crate" },
      { x: -14, z: 0, w: 3, d: 3, kind: "crate" },
      { x: 14, z: 0, w: 3, d: 3, kind: "crate" },
    ],
  },

  maze: {
    name: "Mê Cung",
    obstacles: [
      // Nhiều tường hẹp đan xen tạo lối đi ngoằn ngoèo, giao tranh tầm gần
      { x: -27, z: -10, w: 14, d: 3, kind: "wall" },
      { x: -14, z: -10, w: 3, d: 18, kind: "wall" },
      { x: 0, z: -22, w: 20, d: 3, kind: "wall" },
      { x: 14, z: -10, w: 3, d: 18, kind: "wall" },
      { x: 27, z: -10, w: 14, d: 3, kind: "wall" },
      { x: -27, z: 10, w: 14, d: 3, kind: "wall" },
      { x: -14, z: 10, w: 3, d: 18, kind: "wall" },
      { x: 0, z: 22, w: 20, d: 3, kind: "wall" },
      { x: 14, z: 10, w: 3, d: 18, kind: "wall" },
      { x: 27, z: 10, w: 14, d: 3, kind: "wall" },
      { x: 0, z: 0, w: 6, d: 6, kind: "bunker" },
      { x: -32, z: 0, w: 4, d: 4, kind: "crate" },
      { x: 32, z: 0, w: 4, d: 4, kind: "crate" },
    ],
  },
};

export const DEFAULT_MAP = "arena";
export const MAP_IDS = Object.keys(MAPS);

export function isValidMap(id) {
  return Object.prototype.hasOwnProperty.call(MAPS, id);
}
