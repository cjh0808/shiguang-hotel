/* tools/gen 共用：固定种子随机数 + 装箱几何 / 求解（纯 Node ESM，零第三方依赖） */
import { pathToFileURL } from 'node:url';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function norm(shape) {
  const mx = Math.min(...shape.map((p) => p[0]));
  const my = Math.min(...shape.map((p) => p[1]));
  return shape.map(([x, y]) => [x - mx, y - my]);
}

export function rotateCW(shape) {
  return norm(shape.map(([x, y]) => [-y, x]));
}

export function rotateShape(shape, times) {
  let cur = norm(shape);
  const n = ((times % 4) + 4) % 4;
  for (let i = 0; i < n; i++) cur = rotateCW(cur);
  return cur;
}

export function sig(shape) {
  return JSON.stringify([...shape].sort((a, b) => a[1] - b[1] || a[0] - b[0]));
}

export function canonicalKey(shape) {
  const keys = [];
  let cur = norm(shape);
  for (let r = 0; r < 4; r++) {
    keys.push(sig(cur));
    cur = rotateCW(cur);
  }
  return keys.sort()[0];
}

export function bbox(shape) {
  return {
    w: Math.max(...shape.map((p) => p[0])) + 1,
    h: Math.max(...shape.map((p) => p[1])) + 1,
  };
}

export function key(x, y) {
  return x + ',' + y;
}

/* 去重后的顺时针朝向：第一项永远是初始朝向（initial），附带顺转次数 rot */
export function orientationsWithRot(shape) {
  const out = [];
  let cur = norm(shape);
  for (let r = 0; r < 4; r++) {
    if (!out.some((o) => sig(o.shape) === sig(cur))) out.push({ shape: cur, rot: r });
    cur = rotateCW(cur);
  }
  return out;
}

export function orientations(shape) {
  return orientationsWithRot(shape).map((o) => o.shape);
}

export function isCli(url) {
  if (!process.argv[1]) return false;
  return url === pathToFileURL(process.argv[1]).href;
}
