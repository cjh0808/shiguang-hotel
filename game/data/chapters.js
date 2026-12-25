/* 章节注册表：main.js / store.js 只跟它打交道，加第 2~5 章时改这里 + 加 data/chN.js
 * 约定：章节数据文件挂 SG.CH<N> = { levels: [...] }；本文件决定加载顺序与元信息。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const CHAPTERS = [
    {
      id: 'ch1',
      num: 1,
      title: '撕掉的一页',
      source: 'CH1', // 章节数据挂在 SG.CH1
      card: {
        id: 'ch1-memory',
        title: '回忆卡 · 撕掉的那一页',
        text: '第 1 章通关纪念：保险柜最底下那张撕掉的纸。',
      },
    },
  ];

  /* 展平成全局关卡序列：每个元素 { level, chapter, chapterIndex, globalIndex } */
  function flatten() {
    const out = [];
    CHAPTERS.forEach((ch, ci) => {
      const data = SG[ch.source];
      if (!data || !Array.isArray(data.levels)) return;
      data.levels.forEach((level) => {
        out.push({ level, chapter: ch, chapterIndex: ci, globalIndex: out.length });
      });
    });
    return out;
  }

  function chapterOf(chapterId) {
    return CHAPTERS.find((c) => c.id === chapterId) || null;
  }

  SG.Chapters = { list: CHAPTERS, flatten, chapterOf, flattenCache: null };
  SG.Chapters.all = function all() {
    if (!SG.Chapters.flattenCache) SG.Chapters.flattenCache = flatten();
    return SG.Chapters.flattenCache;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
