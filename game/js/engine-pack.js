/* 机制 A：装箱（纯逻辑，不碰 DOM / localStorage）
 * 判定语义与 tools/prototype/check.js 对齐：
 * - 形状旋转：UI 用顺时针 90°；求解器用与 check.js 相同的逆时针生成顺序（四向集合一致）。
 * - 吸附：离物件包围盒中心最近的合法落点，阈值 0.45 格；平局取离手指更近的。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};
  const SNAP_THRESHOLD = 0.45;

  function norm(shape) {
    const mx = Math.min(...shape.map((p) => p[0]));
    const my = Math.min(...shape.map((p) => p[1]));
    return shape.map(([x, y]) => [x - mx, y - my]);
  }

  /* 屏幕坐标（y 向下）顺时针 90°：(x, y) -> (-y, x) */
  function rotateCW(shape) {
    return norm(shape.map(([x, y]) => [-y, x]));
  }

  /* 与 check.js 的 rot 一致（逆时针），仅用于求解器朝向枚举 */
  function rotateCCW(shape) {
    return norm(shape.map(([x, y]) => [y, -x]));
  }

  function rotateShape(shape, times) {
    let cur = norm(shape);
    const n = ((times % 4) + 4) % 4;
    for (let i = 0; i < n; i++) cur = rotateCW(cur);
    return cur;
  }

  function bbox(shape) {
    return {
      w: Math.max(...shape.map((p) => p[0])) + 1,
      h: Math.max(...shape.map((p) => p[1])) + 1,
    };
  }

  function sig(shape) {
    return JSON.stringify([...shape].sort((a, b) => a[1] - b[1] || a[0] - b[0]));
  }

  /* 去重后的四向朝向；第一个永远是初始朝向（与 check.js 一致） */
  function orientations(shape) {
    const out = [];
    let cur = norm(shape);
    for (let i = 0; i < 4; i++) {
      if (!out.some((o) => sig(o) === sig(cur))) out.push(cur);
      cur = rotateCCW(cur);
    }
    return out;
  }

  function key(x, y) {
    return x + ',' + y;
  }

  function blockedSet(pack) {
    return new Set((pack.blocked || []).map(([x, y]) => key(x, y)));
  }

  function canPlaceWithBlocked(pack, blocked, shape, gx, gy, occupied) {
    const occ = occupied || new Set();
    for (const [dx, dy] of shape) {
      const x = gx + dx;
      const y = gy + dy;
      if (x < 0 || y < 0 || x >= pack.cols || y >= pack.rows) return false;
      const k = key(x, y);
      if (blocked.has(k) || occ.has(k)) return false;
    }
    return true;
  }

  function canPlace(pack, shape, gx, gy, occupied) {
    return canPlaceWithBlocked(pack, blockedSet(pack), shape, gx, gy, occupied);
  }

  function placeCells(shape, gx, gy) {
    return shape.map(([dx, dy]) => [gx + dx, gy + dy]);
  }

  /* placements[i] = { x, y, rot } | null；全部落位且不越界/不压死格/不重叠才算通关 */
  function isSolved(pack, placements) {
    if (!Array.isArray(placements) || placements.length !== pack.items.length) return false;
    const blocked = blockedSet(pack);
    const occ = new Set();
    for (let i = 0; i < pack.items.length; i++) {
      const p = placements[i];
      if (!p) return false;
      const shape = rotateShape(pack.items[i].shape, p.rot || 0);
      if (!canPlaceWithBlocked(pack, blocked, shape, p.x, p.y, occ)) return false;
      for (const [dx, dy] of shape) occ.add(key(p.x + dx, p.y + dy));
    }
    return true;
  }

  /* 离物件包围盒中心最近的合法落点；平局取离手指更近的 */
  function nearestPlacement(pack, itemIndex, rot, center, occupied, finger) {
    const shape = rotateShape(pack.items[itemIndex].shape, rot);
    const bb = bbox(shape);
    const blocked = blockedSet(pack);
    const occ = occupied || new Set();
    let best = null;
    for (let gy = 0; gy + bb.h <= pack.rows; gy++) {
      for (let gx = 0; gx + bb.w <= pack.cols; gx++) {
        if (!canPlaceWithBlocked(pack, blocked, shape, gx, gy, occ)) continue;
        const cx = gx + bb.w / 2;
        const cy = gy + bb.h / 2;
        const dist = Math.hypot(cx - center.x, cy - center.y);
        const fingerDist = finger ? Math.hypot(cx - finger.x, cy - finger.y) : 0;
        const better = !best
          || dist < best.dist - 1e-9
          || (Math.abs(dist - best.dist) <= 1e-9 && finger && fingerDist < best.fingerDist - 1e-9);
        if (better) {
          best = { x: gx, y: gy, dist, fingerDist, w: bb.w, h: bb.h };
        }
      }
    }
    return best;
  }

  function previewForDrag(pack, itemIndex, rot, center, occupied, finger) {
    const shape = rotateShape(pack.items[itemIndex].shape, rot);
    const bb = bbox(shape);
    const blocked = blockedSet(pack);
    const occ = occupied || new Set();
    const nearest = nearestPlacement(pack, itemIndex, rot, center, occ, finger);
    const snap = !!(nearest && nearest.dist <= SNAP_THRESHOLD + 1e-9);
    const rounded = {
      x: Math.round(center.x - bb.w / 2),
      y: Math.round(center.y - bb.h / 2),
    };
    const blockedOverlap = shape.some(([dx, dy]) => blocked.has(key(rounded.x + dx, rounded.y + dy)));
    const roundedValid = canPlaceWithBlocked(pack, blocked, shape, rounded.x, rounded.y, occ);
    return {
      shape,
      w: bb.w,
      h: bb.h,
      nearest,
      snap,
      rounded,
      blockedOverlap,
      roundedValid,
    };
  }

  function freeCells(pack) {
    const walls = (pack.blocked || []).length;
    const used = pack.items.reduce((s, it) => s + it.shape.length, 0);
    return pack.cols * pack.rows - walls - used;
  }

  /* 回溯求解器：与 tools/prototype/check.js 的 solve 同语义
   * opts.canonicalOnly=true 时只用初始朝向（用于验证“必须旋转”）
   */
  function solvePack(pack, opts) {
    const canonicalOnly = !!(opts && opts.canonicalOnly);
    const all = !!(opts && opts.all);
    const { cols, rows, items } = pack;
    const occ = new Set((pack.blocked || []).map(([x, y]) => key(x, y)));
    let solutions = 0;
    let nodes = 0;
    const order = items.map((_, i) => i).sort((a, b) => items[b].shape.length - items[a].shape.length);
    const orientationsList = items.map((it) => orientations(it.shape));

    function rec(k) {
      nodes++;
      if (k === order.length) {
        solutions++;
        return;
      }
      const idx = order[k];
      const ors = canonicalOnly ? [orientationsList[idx][0]] : orientationsList[idx];
      for (const shape of ors) {
        const bb = bbox(shape);
        for (let y = 0; y + bb.h <= rows; y++) {
          for (let x = 0; x + bb.w <= cols; x++) {
            let ok = true;
            for (const [dx, dy] of shape) {
              if (occ.has(key(x + dx, y + dy))) {
                ok = false;
                break;
              }
            }
            if (!ok) continue;
            for (const [dx, dy] of shape) occ.add(key(x + dx, y + dy));
            rec(k + 1);
            for (const [dx, dy] of shape) occ.delete(key(x + dx, y + dy));
            if (solutions >= 1 && !all) return;
          }
        }
      }
    }

    rec(0);
    return { solutions, nodes };
  }

  SG.EnginePack = {
    SNAP_THRESHOLD,
    norm,
    rotateCW,
    rotateCCW,
    rotateShape,
    bbox,
    sig,
    orientations,
    key,
    blockedSet,
    canPlace,
    placeCells,
    isSolved,
    nearestPlacement,
    previewForDrag,
    freeCells,
    solvePack,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
