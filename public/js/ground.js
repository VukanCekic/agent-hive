// The shape of the floor. No drawing here, so tests can use it too.
export const QUEEN_AT = { x: 0, y: .28, z: -8.1 };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hsh = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hsh(i, j) * (1 - u) + hsh(i + 1, j) * u) * (1 - v) + (hsh(i, j + 1) * (1 - u) + hsh(i + 1, j + 1) * u) * v; };
export function groundHeight(x, z) {
  const d = Math.hypot(x - QUEEN_AT.x, (z - QUEEN_AT.z) * 1.05); const mound = .42 * (1 - sm(1.8, 5.2, d)); const wall = Math.pow(Math.max(0, Math.abs(x) - 12) * .24, 1.7);
  return mound + wall + (n2(x * .55 + 9, z * .55) - .5) * .16 + (n2(x * 1.7, z * 1.7 + 4) - .5) * .045;
}
