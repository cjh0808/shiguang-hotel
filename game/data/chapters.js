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
        text: '第 1 章通关纪念：保险柜最底下那张撕掉的纸，背面还有一行字。',
      },
    },
  ];

  /* gen:ch2:start */
  CHAPTERS.push({
    id: 'ch2',
    num: 2,
    title: '302 的客人',
    source: 'CH2',
    card: {
      id: 'ch2-memory',
      title: '回忆卡 · 两只杯子',
      text: '第 2 章通关纪念：柜子最底下压着两只杯子，一只杯沿有口红印。',
    },
  });
  /* gen:ch2:end */

  /* gen:ch3:start */
  CHAPTERS.push({
    id: 'ch3',
    num: 3,
    title: '雨夜',
    source: 'CH3',
    card: {
      id: 'ch3-memory',
      title: '回忆卡 · 413 房',
      text: '第 3 章通关纪念：登记簿最后一页多出一行——413 房，已入住。可这栋楼只有三层。',
    },
  });
  /* gen:ch3:end */

  /* gen:ch4:start */
  CHAPTERS.push({
    id: 'ch4',
    num: 4,
    title: '旧账',
    source: 'CH4',
    card: {
      id: 'ch4-memory',
      title: '回忆卡 · 同一个签名',
      text: '第 4 章通关纪念：十年前的同一天，同一个人，在两张登记单上签了同一个名字。',
    },
  });
  /* gen:ch4:end */

  /* gen:ch5:start */
  CHAPTERS.push({
    id: 'ch5',
    num: 5,
    title: '交班',
    source: 'CH5',
    card: {
      id: 'ch5-memory',
      title: '回忆卡 · 前辈',
      text: '第 5 章通关纪念：来接班的夜班生，在门口叫了你一声「前辈」。',
    },
  });
  /* gen:ch5:end */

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
