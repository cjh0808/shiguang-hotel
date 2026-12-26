/* 第 4 章关卡数据（由 tools/gen/build-chapter.mjs 从 tools/gen/spec-ch4.json 生成，勿手改）
 * 通过 globalThis.SG.CH4 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const LEVELS = [
    {
      id: '4-1',
      name: '归档顺序',
      prompt: '把去年的住宿单按规矩归档，顺序错了要重来。',
      win: '档案归好了。最底下一叠的边角被摸得发毛，可它十年没人翻过。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'label', label: '写标签贴盒侧' },
          { k: 'box', label: '装进档案盒' },
          { k: 'sort', label: '按月份分堆' },
          { k: 'dump', label: '整箱直接塞进柜子' },
          { k: 'later', label: '先放着，明天再贴标签' }
        ],
        correct: ['sort', 'box', 'label'],
      },
    },
    {
      id: '4-2',
      name: '核对旧账',
      prompt: '月底对账，差一笔就要从头核。',
      win: '账对上了。只有一栏的笔迹是新的，墨色还亮。',
      mech: {
        type: 'pack', cols: 5, rows: 3,
        blocked: [[4, 0], [0, 2], [4, 2]],
        deadStyle: 'corner',
        items: [
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#d8d1c0', label: '床单' },
          { shape: [[1, 0], [0, 0], [0, 1]], color: '#a8563f', label: '枕套' },
          { shape: [[3, 0], [2, 0], [1, 0], [0, 0], [0, 1]], color: '#6b8f71', label: '抹布' }
        ],
      },
    },
    {
      id: '4-3',
      name: '找那一页',
      prompt: '旧账本里缺一页，翻的时候手要稳。',
      win: '找到了。十年前的同一天，登记簿里那一页被人撕过又粘回去。',
      mech: { type: 'timing', hits: 3, windowPct: 14, speed: 30, windowCenter: 50 },
    },
    {
      id: '4-4',
      name: '搬档案箱',
      prompt: '档案室的箱子要挪到最里面去，别磕着。',
      win: '箱子挪好了。最里面那只，锁是新的。',
      mech: {
        type: 'pack', cols: 5, rows: 3,
        blocked: [[0, 0], [4, 0], [4, 2]],
        deadStyle: 'corner',
        items: [
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#7f8c9b', label: '床单' },
          { shape: [[1, 1], [1, 0], [0, 0]], color: '#d8d1c0', label: '枕套' },
          { shape: [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3]], color: '#a8563f', label: '抹布' }
        ],
      },
    },
    {
      id: '4-5',
      name: '复印机卡纸',
      prompt: '复印机又卡纸了，卡在里面的那页要取出来。',
      win: '纸取出来了。那页上有个名字，被复印了很多遍。',
      mech: {
        type: 'pack', cols: 5, rows: 3,
        blocked: [[0, 0], [4, 0], [4, 2]],
        deadStyle: 'corner',
        items: [
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#7f8c9b', label: '床单' },
          { shape: [[0, 1], [1, 1], [1, 0]], color: '#d8d1c0', label: '枕套' },
          { shape: [[1, 3], [1, 2], [0, 2], [0, 1], [0, 0]], color: '#a8563f', label: '抹布' }
        ],
      },
    },
    {
      id: '4-6',
      name: '潮湿的账本',
      prompt: '地下室返潮，账本得一本一本翻开来吹。',
      win: '账本干了。有几页的墨水，被人补过。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'stack', label: '差不多就叠回去' },
          { k: 'hot', label: '用吹风机热风猛吹' },
          { k: 'dry', label: '干透了再合上' },
          { k: 'fan', label: '用电扇低档吹' },
          { k: 'open', label: '一页一页翻开' }
        ],
        correct: ['open', 'fan', 'dry'],
      },
    },
    {
      id: '4-7',
      name: '楼上漏水',
      prompt: '楼上漏下来的水正往档案柜里淌。',
      win: '水挡住了。柜子最上层少了一本，登记卡上写着十年前已归还。',
      mech: { type: 'timing', hits: 3, windowPct: 13, speed: 32, windowCenter: 50 },
    },
    {
      id: '4-8',
      name: '对账',
      prompt: '两本账要合上：先把单据理清，再装箱封存。',
      win: '账合上了。两本对不上的那一笔，日期写的是明天。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            prompt: '两本账摊开，先翻哪本不能乱。',
            steps: [
              { k: 'mark', label: '把差额那页做记号' },
              { k: 'old', label: '先摆十年前那本' },
              { k: 'new', label: '再摆今年的' },
              { k: 'skip', label: '差额小，先跳过' },
              { k: 'mix', label: '两本混在一起核对' }
            ],
            correct: ['old', 'new', 'mark'],
          },
          {
            type: 'pack', cols: 4, rows: 4,
            prompt: '账单理清了。散页要全塞进档案盒，一格都不剩。',
            blocked: [[1, 1], [1, 2], [2, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#d8d1c0', label: '床单' },
              { shape: [[0, 0], [1, 0], [2, 0]], color: '#a8563f', label: '枕套' },
              { shape: [[1, 0], [0, 0], [0, 1]], color: '#6b8f71', label: '抹布' },
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '布草袋' }
            ],
          }
        ]
      },
    },
    {
      id: '4-9',
      name: '签名页',
      prompt: '关键那一页要取出来存档：先装箱，再盖章。',
      win: '章盖下去了。同一个名字签了两次，日期是同一天。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 5, rows: 4,
            blocked: [[3, 1], [1, 2], [3, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#7f8c9b', label: '椅垫' },
              { shape: [[0, 0], [0, 1], [1, 1]], color: '#d8d1c0', label: '窗台布' },
              { shape: [[0, 0], [0, 1], [0, 2]], color: '#a8563f', label: '桌面布' },
              { shape: [[1, 0], [0, 0], [0, 1]], color: '#6b8f71', label: '托盘' },
              { shape: [[1, 0], [1, 1], [0, 1], [0, 2]], color: '#b08968', label: '布草袋' }
            ],
          },
          {
            type: 'timing',
            prompt: '装箱封好了。盖章要压准——手抖就作废。',
            hits: 3, windowPct: 12, speed: 32, windowCenter: 50,
          }
        ]
      },
    },
    {
      id: '4-10',
      name: '交班',
      prompt: '天快亮了，把桌面清干净再走。',
      win: '早班来了。他拿走那页纸，看了很久，什么也没说。',
      mech: {
        type: 'pack', cols: 3, rows: 3,
        blocked: [[2, 2]],
        deadStyle: 'corner',
        items: [
          { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
          { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
        ],
      },
    }
  ];

  SG.CH4 = { levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
