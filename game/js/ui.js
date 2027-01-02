/* DOM 渲染与事件：装箱拖拽/旋转/预览、顺序点选、时机进度条、提示与红闪 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  /* 音效 / 触感是锦上添花：Sound 模块缺席或浏览器不给声，玩法一律不受影响 */
  function sfx(name) {
    if (SG.Sound && SG.Sound.play) SG.Sound.play(name);
  }
  function buzz(pattern) {
    if (SG.Sound && SG.Sound.haptic) SG.Sound.haptic(pattern);
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function textColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return '#ffffff';
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#1b1a17' : '#f6f1e6';
  }

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 顺序按钮打乱：确定性种子，避免答案直接按顺序排好 */
  function shuffleSteps(steps, correct, seedStr) {
    const arr = steps.slice();
    const rnd = mulberry32(hashSeed(String(seedStr)));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (arr.length > 2 && arr[0].k === correct[0] && arr[1].k === correct[1]) {
      const tmp = arr[0];
      arr[0] = arr[arr.length - 1];
      arr[arr.length - 1] = tmp;
    }
    return arr;
  }

  function showPrompt(node, text) {
    if (!node) return;
    /* 第 13 轮：提示以前 3 秒后自动淡出——玩家还没读完，线索就没了。
       现在整关常驻（换段直接换字、不闪），只在离开关卡时由 hidePrompt 收起。 */
    const t = text || '';
    if (node.classList.contains('show') && node.textContent === t) return;
    node.textContent = t;
    if (!node.classList.contains('show')) {
      void node.offsetWidth;
      node.classList.add('show');
    }
  }

  function hidePrompt(node) {
    if (!node) return;
    node.classList.remove('show');
  }

  function flashRed() {
    let node = document.getElementById('screen-flash');
    if (!node) {
      node = el('div', 'screen-flash');
      node.id = 'screen-flash';
      document.body.appendChild(node);
    }
    if (node._sgFlashTimer) clearTimeout(node._sgFlashTimer);
    node.classList.remove('on');
    void node.offsetWidth;
    node.classList.add('on');
    node._sgFlashTimer = setTimeout(() => {
      node.classList.remove('on');
      node._sgFlashTimer = 0;
    }, 300);
  }

  /* ---------- 机制 A：装箱 ---------- */
  function mountPack(mech, host, opts) {
    const o = opts || {};
    const hint = o.hint || function () {};
    const items = mech.items;
    const cols = mech.cols;
    const rows = mech.rows;
    const blocked = SG.EnginePack.blockedSet(mech);
    const rots = items.map(() => 0);
    const placed = new Map();
    let selected = -1;
    let pending = null;
    let drag = null;
    let destroyed = false;
    const timers = [];

    function later(fn, ms) {
      const id = setTimeout(() => {
        const i = timers.indexOf(id);
        if (i >= 0) timers.splice(i, 1);
        if (!destroyed) fn();
      }, ms);
      timers.push(id);
      return id;
    }

    const winW = (typeof window !== 'undefined' && window.innerWidth) || 375;
    const winH = (typeof window !== 'undefined' && window.innerHeight) || 800;
    const appWidth = Math.min(winW, 440);
    const avail = appWidth - 32;
    /* 3~4 列的板以前被 68px 封顶，在手机上白留一大片；放宽到 96px。
       但竖屏矮机型（360×640 / 375×667）要同时按高度收：页头 + 常驻提示 + 说明 + 托盘 + 页脚
       约占 394px，剩下的才分给棋盘，否则底部的「旋转 ↻」会被顶出屏幕（2027-01-02 ux-audit 实测）。 */
    const widthCell = Math.floor(avail / cols);
    const heightCell = Math.floor((winH - 394) / rows);
    const cell = Math.max(24, Math.min(96, widthCell, heightCell));

    const wrap = el('div', 'pack-wrap');
    const board = el('div', 'pack-board');
    board.style.width = (cols * cell) + 'px';
    board.style.height = (rows * cell) + 'px';

    const cellsLayer = el('div', 'board-cells');
    cellsLayer.style.gridTemplateColumns = 'repeat(' + cols + ', ' + cell + 'px)';
    cellsLayer.style.gridTemplateRows = 'repeat(' + rows + ', ' + cell + 'px)';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = el('div', 'cell' + (blocked.has(SG.EnginePack.key(x, y)) ? ' blocked' : ''));
        c.style.width = cell + 'px';
        c.style.height = cell + 'px';
        cellsLayer.appendChild(c);
      }
    }
    const previewLayer = el('div', 'board-preview');
    const itemsLayer = el('div', 'board-items');
    board.appendChild(cellsLayer);
    board.appendChild(previewLayer);
    board.appendChild(itemsLayer);
    const tray = el('div', 'tray');
    const cap = el('div', 'pack-cap', '把物品拖进格子里摆好 · 点选后可按「旋转 ↻」');
    wrap.appendChild(cap);
    wrap.appendChild(board);
    wrap.appendChild(tray);
    host.appendChild(wrap);

    function occupiedKeys() {
      const occ = new Set();
      placed.forEach((p, idx) => {
        const shape = SG.EnginePack.rotateShape(items[idx].shape, p.rot);
        for (const [dx, dy] of shape) occ.add(SG.EnginePack.key(p.x + dx, p.y + dy));
      });
      return occ;
    }

    function buildShapeEl(shape, color, label, cellPx, cls) {
      const bb = SG.EnginePack.bbox(shape);
      const node = el('div', cls || 'pack-item');
      node.style.width = (bb.w * cellPx) + 'px';
      node.style.height = (bb.h * cellPx) + 'px';
      for (const [dx, dy] of shape) {
        const c = el('div', 'item-cell');
        c.style.left = (dx * cellPx) + 'px';
        c.style.top = (dy * cellPx) + 'px';
        c.style.width = cellPx + 'px';
        c.style.height = cellPx + 'px';
        c.style.background = color;
        node.appendChild(c);
      }
      if (label) {
        const lb = el('div', 'item-label', label);
        lb.style.color = textColor(color);
        node.appendChild(lb);
      }
      return node;
    }

    function renderBoard() {
      clear(itemsLayer);
      placed.forEach((p, idx) => {
        const it = items[idx];
        const shape = SG.EnginePack.rotateShape(it.shape, p.rot);
        const node = buildShapeEl(shape, it.color, it.label, cell, 'pack-item');
        node.style.left = (p.x * cell) + 'px';
        node.style.top = (p.y * cell) + 'px';
        node.addEventListener('pointerdown', (ev) => onPointerDown(idx, ev, 'placed', node));
        itemsLayer.appendChild(node);
      });
    }

    function renderTray() {
      clear(tray);
      items.forEach((it, idx) => {
        if (placed.has(idx)) return;
        const chip = el('div', 'chip' + (idx === selected ? ' sel' : ''));
        const shape = SG.EnginePack.rotateShape(it.shape, rots[idx]);
        const bb = SG.EnginePack.bbox(shape);
        const mini = el('div', 'mini');
        mini.style.gridTemplateColumns = 'repeat(' + bb.w + ', 10px)';
        mini.style.color = it.color;
        for (let y = 0; y < bb.h; y++) {
          for (let x = 0; x < bb.w; x++) {
            const on = shape.some((p) => p[0] === x && p[1] === y);
            const s = el('span', on ? 'on' : null);
            if (on) s.style.background = it.color;
            mini.appendChild(s);
          }
        }
        chip.appendChild(mini);
        chip.appendChild(el('div', 'lbl', it.label));
        chip.addEventListener('pointerdown', (ev) => onPointerDown(idx, ev, 'tray', chip));
        tray.appendChild(chip);
      });
    }

    function clearPreview() {
      clear(previewLayer);
    }

    function renderPreview(preview, color) {
      clearPreview();
      if (!preview) return;
      let placement = null;
      let bad = false;
      let alpha = 0.45;
      if (preview.snap) {
        placement = preview.nearest;
        alpha = 0.45;
      } else if (preview.blockedOverlap || !preview.roundedValid) {
        placement = preview.rounded;
        bad = true;
        alpha = 0.65;
      } else if (preview.nearest) {
        placement = preview.nearest;
        alpha = 0.18;
      }
      if (!placement) return;
      const fill = bad ? 'rgba(168,86,63,0.75)' : color;
      for (const [dx, dy] of preview.shape) {
        const x = placement.x + dx;
        const y = placement.y + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const c = el('div', 'preview-cell' + (bad ? ' bad' : ''));
        c.style.left = (x * cell) + 'px';
        c.style.top = (y * cell) + 'px';
        c.style.width = cell + 'px';
        c.style.height = cell + 'px';
        c.style.background = fill;
        c.style.opacity = String(alpha);
        previewLayer.appendChild(c);
      }
    }

    function cleanupDragListeners() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    }

    function onPointerDown(idx, ev, source, node) {
      if (destroyed || pending || drag) return;
      if (ev.button != null && ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      const rot = source === 'placed' ? placed.get(idx).rot : rots[idx];
      pending = {
        idx,
        source,
        node,
        rot,
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        originRect: node.getBoundingClientRect(),
      };
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    }

    function beginDrag(ev) {
      const p = pending;
      const idx = p.idx;
      if (p.source === 'placed') {
        placed.delete(idx);
        rots[idx] = p.rot;
        selected = idx;
        renderBoard();
        renderTray();
      } else {
        selected = idx;
        p.node.classList.add('sel', 'dragging');
        tray.querySelectorAll('.chip').forEach((c) => {
          if (c !== p.node) c.classList.remove('sel');
        });
      }
      const shape = SG.EnginePack.rotateShape(items[idx].shape, p.rot);
      const bb = SG.EnginePack.bbox(shape);
      const ghost = buildShapeEl(shape, items[idx].color, items[idx].label, cell, 'pack-ghost');
      ghost.style.width = (bb.w * cell) + 'px';
      ghost.style.height = (bb.h * cell) + 'px';
      document.body.appendChild(ghost);
      sfx('pick');
      drag = {
        idx,
        rot: p.rot,
        ghost,
        w: bb.w,
        h: bb.h,
        preview: null,
        pointerId: p.pointerId,
      };
      hint('');
      updateDrag(ev);
    }

    function updateDrag(ev) {
      if (!drag) return;
      const cx = ev.clientX;
      const cy = ev.clientY - 40;
      drag.ghost.style.left = (cx - (drag.w * cell) / 2) + 'px';
      drag.ghost.style.top = (cy - (drag.h * cell) / 2) + 'px';
      const rect = board.getBoundingClientRect();
      const center = {
        x: (cx - rect.left) / cell,
        y: (cy - rect.top) / cell,
      };
      const finger = {
        x: (ev.clientX - rect.left) / cell,
        y: (ev.clientY - rect.top) / cell,
      };
      const preview = SG.EnginePack.previewForDrag(mech, drag.idx, drag.rot, center, occupiedKeys(), finger);
      drag.preview = preview;
      renderPreview(preview, items[drag.idx].color);
    }

    function onPointerMove(ev) {
      if (!pending || ev.pointerId !== pending.pointerId) return;
      if (!drag) {
        const dx = ev.clientX - pending.startX;
        const dy = ev.clientY - pending.startY;
        if (Math.hypot(dx, dy) < 6) return;
        beginDrag(ev);
      }
      ev.preventDefault();
      updateDrag(ev);
    }

    function reboundGhost(ghost, originRect) {
      const w = parseFloat(ghost.style.width) || 0;
      const h = parseFloat(ghost.style.height) || 0;
      ghost.style.transition = 'left .18s ease-out, top .18s ease-out, opacity .18s ease-out';
      ghost.style.left = (originRect.left + originRect.width / 2 - w / 2) + 'px';
      ghost.style.top = (originRect.top + originRect.height / 2 - h / 2) + 'px';
      ghost.style.opacity = '0.35';
      later(() => {
        if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
      }, 200);
    }

    function placeItem(idx, x, y, rot) {
      placed.set(idx, { x, y, rot });
      rots[idx] = rot;
      selected = -1;
      renderBoard();
      renderTray();
      hint('');
      sfx('place');
      buzz(8);
      if (placed.size === items.length) {
        const placements = items.map((_, i) => placed.get(i) || null);
        if (SG.EnginePack.isSolved(mech, placements) && o.onComplete) o.onComplete();
        else if (!SG.EnginePack.isSolved(mech, placements)) {
          /* 全部落位却没解开：以前是一片沉默，玩家不知道是"没放完"还是"放错了" */
          hint('都放进去了，但还不对——调一下朝向或位置', true);
          sfx('wrong');
          buzz([12, 30, 12]);
        }
      }
    }

    function onPointerUp(ev) {
      if (!pending || ev.pointerId !== pending.pointerId) return;
      const p = pending;
      if (drag) {
        const preview = drag.preview;
        const ghost = drag.ghost;
        const idx = drag.idx;
        const rot = drag.rot;
        cleanupDragListeners();
        drag = null;
        pending = null;
        clearPreview();
        if (preview && preview.snap && preview.nearest) {
          if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
          placeItem(idx, preview.nearest.x, preview.nearest.y, rot);
        } else {
          reboundGhost(ghost, p.originRect);
          renderTray();
          hint('放不下，换个位置', true);
          sfx('wrong');
          buzz(15);
        }
      } else {
        cleanupDragListeners();
        pending = null;
        if (p.source === 'tray') {
          selected = selected === p.idx ? -1 : p.idx;
          renderTray();
          sfx('tap');
          if (selected >= 0) hint('已选中「' + items[selected].label + '」，可拖动或点旋转');
          else hint('');
        } else {
          const pl = placed.get(p.idx);
          if (pl) {
            placed.delete(p.idx);
            rots[p.idx] = pl.rot;
            selected = p.idx;
            renderBoard();
            renderTray();
            hint('已拿起「' + items[p.idx].label + '」');
            sfx('pick');
          }
        }
      }
    }

    function onPointerCancel(ev) {
      if (!pending || ev.pointerId !== pending.pointerId) return;
      const p = pending;
      cleanupDragListeners();
      if (drag) {
        const ghost = drag.ghost;
        drag = null;
        pending = null;
        clearPreview();
        reboundGhost(ghost, p.originRect);
        renderTray();
      } else {
        pending = null;
      }
    }

    function rotate() {
      if (destroyed) return false;
      if (selected < 0) {
        hint('先点选一件物品，再点旋转', true);
        sfx('wrong');
        return false;
      }
      if (placed.has(selected)) {
        hint('已落位的物品要先拿起来再旋转', true);
        sfx('wrong');
        return false;
      }
      rots[selected] = (rots[selected] + 1) % 4;
      renderTray();
      hint('「' + items[selected].label + '」已顺时针旋转');
      sfx('rotate');
      buzz(6);
      return true;
    }

    function destroy() {
      destroyed = true;
      cleanupDragListeners();
      if (drag && drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
      drag = null;
      pending = null;
      timers.forEach(clearTimeout);
      timers.length = 0;
      clearPreview();
      /* 回弹动画期间玩家点了「重来/选关」时，.pack-ghost 还挂在 body 上；统一收尸 */
      if (typeof document !== 'undefined') {
        const stray = document.body.querySelectorAll('.pack-ghost');
        for (let i = 0; i < stray.length; i++) stray[i].parentNode.removeChild(stray[i]);
      }
    }

    renderBoard();
    renderTray();

    return {
      type: 'pack',
      rotate,
      destroy,
      getSelected() {
        return selected;
      },
    };
  }

  /* ---------- 机制 B：顺序 ---------- */
  function mountSeq(mech, host, opts) {
    const o = opts || {};
    const hint = o.hint || function () {};
    const state = SG.EngineSeq.createSeq(mech);
    const timers = [];
    let destroyed = false;

    function later(fn, ms) {
      const id = setTimeout(() => {
        const i = timers.indexOf(id);
        if (i >= 0) timers.splice(i, 1);
        if (!destroyed) fn();
      }, ms);
      timers.push(id);
      return id;
    }

    const box = el('div', 'steps');
    const order = shuffleSteps(mech.steps, mech.correct, o.seed || mech.steps.map((s) => s.k).join(','));

    // 顺序关要把「这是什么任务、还剩几步」写在脸上：
    // 玩家第一次看到一排像对话选项的按钮，既不知道要排序，也不知道要排几步。
    // 第 7 轮真人反馈：一行小字仍然不够——改成「编号进度条 + 动作格」，让"有先后"变成看得见的结构。
    const total = (mech.correct || mech.first || []).length;
    const cap = el('div', 'seq-cap', '不是选剧情：这几件事有先后，挨个点');
    // 第 9 轮真人反馈："看懂了是排序，但不知道先哪件"——口令不能只活在开场白里，
    // 要在按钮旁边常驻一张「规矩卡」，让"先哪件"变成随时可查的东西。
    const rule = mech.rule ? el('div', 'seq-rule', '规矩：' + mech.rule) : null;
    const head = el('div', 'seq-head', '');
    const rail = el('div', 'seq-rail', '');
    for (let i = 0; i < total; i++) rail.appendChild(el('span', 'seq-dot', String(i + 1)));
    function paintHead(done) {
      const left = Math.max(0, total - done);
      head.textContent = left > 0 ? '还剩 ' + left + ' 步' : '做完了';
      for (let i = 0; i < rail.children.length; i++) {
        rail.children[i].classList.toggle('on', i < done);
      }
    }
    paintHead(0);
    host.appendChild(cap);
    if (rule) host.appendChild(rule);
    host.appendChild(rail);
    host.appendChild(head);

    order.forEach((st) => {
      const b = el('button', 'step');
      b.type = 'button';
      b.appendChild(el('span', 'step-label', st.label));
      const idxSpan = el('span', 'idx', '');
      b.appendChild(idxSpan);
      b.addEventListener('click', () => {
        if (destroyed || state.isDisabled(st.k)) return;
        const res = state.click(st.k);
        if (res.ignored) return;
        if (res.ok) {
          b.classList.add('done');
          b.classList.remove('bad', 'shake');
          b.disabled = true;
          idxSpan.textContent = String(res.done);
          paintHead(res.done);
          hint('');
          sfx('tap');
          if (res.completed && o.onComplete) o.onComplete();
        } else {
          if (o.onWrongTap) o.onWrongTap();
          b.classList.remove('bad', 'shake');
          void b.offsetWidth;
          b.classList.add('bad', 'shake');
          hint('先后反了——先做更早的那件', true);
          sfx('wrong');
          buzz(20);
          if (rule) {
            rule.classList.remove('flash');
            void rule.offsetWidth;
            rule.classList.add('flash');
            later(() => rule.classList.remove('flash'), 900);
          }
          if (res.trap) {
            b.disabled = true;
            b.classList.add('dead');
          }
          later(() => {
            b.classList.remove('bad', 'shake');
          }, 300);
        }
      });
      box.appendChild(b);
    });
    host.appendChild(box);

    return {
      type: 'seq',
      rotate() {
        return false;
      },
      destroy() {
        destroyed = true;
        timers.forEach(clearTimeout);
        timers.length = 0;
      },
    };
  }

  /* ---------- 机制 C：时机 ---------- */
  function mountTiming(mech, host, opts) {
    const o = opts || {};
    const hint = o.hint || function () {};
    const state = SG.EngineTiming.createTiming(mech);
    let bounds = SG.EngineTiming.windowBounds(state);
    const timers = [];
    let destroyed = false;
    let raf = 0;
    let last = 0;

    function later(fn, ms) {
      const id = setTimeout(() => {
        const i = timers.indexOf(id);
        if (i >= 0) timers.splice(i, 1);
        if (!destroyed) fn();
      }, ms);
      timers.push(id);
      return id;
    }

    const box = el('div', 'timing');
    // 第 7 轮真人反馈：指针来回扫、亮区钉在那儿，玩家不知道自己在等什么。
    const cap = el('div', 'timing-cap', '指针扫进亮区的那一下，按「按下」');
    const track = el('div', 'track');
    const zone = el('div', 'zone');
    zone.style.left = bounds.start + '%';
    zone.style.width = bounds.width + '%';
    const knob = el('div', 'knob');
    track.appendChild(zone);
    track.appendChild(knob);
    const dots = el('div', 'dots');
    for (let i = 0; i < state.required; i++) dots.appendChild(el('i'));
    const count = el('div', 'timing-count', '0 / ' + state.required);
    const btn = el('button', 'tap primary', '按下');
    btn.type = 'button';
    box.appendChild(cap);
    box.appendChild(track);
    box.appendChild(dots);
    box.appendChild(count);
    box.appendChild(btn);
    host.appendChild(box);

    function paint() {
      knob.style.left = state.pos + '%';
      count.textContent = state.hits + ' / ' + state.required;
      for (let i = 0; i < dots.children.length; i++) {
        dots.children[i].classList.toggle('on', i < state.hits);
      }
      /* 指针在亮区里时给整条轨道加个"该按了"的状态，别让人盯着数字猜 */
      const inZone = state.pos >= bounds.start && state.pos <= bounds.start + bounds.width;
      track.classList.toggle('ready', inZone);
      /* 命中后窗口会收窄，几何每帧跟着状态走 */
      const b = SG.EngineTiming.windowBounds(state);
      if (b.start !== bounds.start || b.width !== bounds.width) {
        bounds = b;
        zone.style.left = bounds.start + '%';
        zone.style.width = bounds.width + '%';
      }
    }

    function frame(t) {
      if (destroyed) return;
      if (!last) last = t;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      SG.EngineTiming.advance(state, dt);
      paint();
      raf = requestAnimationFrame(frame);
    }

    paint();
    raf = requestAnimationFrame(frame);

    btn.addEventListener('click', () => {
      if (destroyed || state.completed) return;
      const res = SG.EngineTiming.tap(state, Date.now());
      if (res.ignored) return;
      if (res.hit) {
        zone.classList.remove('hit');
        void zone.offsetWidth;
        zone.classList.add('hit');
        later(() => zone.classList.remove('hit'), 180);
        paint();
        hint('命中');
        sfx('hit');
        buzz(10);
        if (res.completed && o.onComplete) o.onComplete();
      } else {
        if (o.onTimingMiss) o.onTimingMiss();
        flashRed();
        paint();
        const early = state.pos < SG.EngineTiming.windowBounds(state).center;
        hint(early ? '早了——从头来' : '晚了——从头来', true);
        sfx('miss');
        buzz([20, 30, 20]);
        later(() => hint(''), 700);
      }
    });

    return {
      type: 'timing',
      rotate() {
        return false;
      },
      destroy() {
        destroyed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        timers.forEach(clearTimeout);
        timers.length = 0;
      },
    };
  }

  SG.UI = {
    el,
    clear,
    textColor,
    showPrompt,
    hidePrompt,
    flashRed,
    mountPack,
    mountSeq,
    mountTiming,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
