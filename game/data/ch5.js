/* 第 5 章关卡数据（由 tools/gen/build-chapter.mjs 从 tools/gen/spec-ch5.json 生成，勿手改）
 * 通过 globalThis.SG.CH5 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const LEVELS = [
    {
      id: '5-1',
      name: '最后一遍巡查',
      prompt: '交班前最后走一遍：走廊、前台、后门，顺序别乱。',
      win: '巡完了。灯都关过一遍，走廊尽头那扇门底下还亮着。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'lockall', label: '所有门一把锁锁死了省事' },
          { k: 'corridor', label: '走一遍走廊的灯' },
          { k: 'skipfloor', label: '二楼反正没人，不去看了' },
          { k: 'desk', label: '回前台对一遍房态' },
          { k: 'backdoor', label: '锁好后门' }
        ],
        correct: ['corridor', 'desk', 'backdoor'],
      },
    },
    {
      id: '5-2',
      name: '退房的东西',
      prompt: '有间房退了，毛巾、水壶、退房单都得放回原处。',
      win: '放回去了。水壶底下压着一张没交的押金条。',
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
      id: '5-3',
      name: '最后一把火',
      prompt: '灶上的水要烧开，关火关晚了就糊锅。',
      win: '火关了。水壶坐回原位，像谁刚用过。',
      mech: { type: 'timing', hits: 3, windowPct: 12, speed: 31, windowCenter: 50 },
    },
    {
      id: '5-4',
      name: '交班清单',
      prompt: '交接清单要一项项点，漏一项就要重头点。',
      win: '清单点完了。最后一栏的签名，跟十年前那张一模一样。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'guess', label: '不够的钱自己先垫上' },
          { k: 'keys', label: '钥匙一把把数' },
          { k: 'cash', label: '现金和账面核对' },
          { k: 'skip', label: '反正就一夜，不点也能交' },
          { k: 'note', label: '把没处理完的事写进交接本' }
        ],
        correct: ['keys', 'cash', 'note'],
      },
    },
    {
      id: '5-5',
      name: '交接的盒子',
      prompt: '一盒登记单要交给下一班，卡格里塞得整整齐齐。',
      win: '盒子满了。最上面那张的日期，是十年前的今天。',
      mech: {
        type: 'pack', cols: 5, rows: 3,
        blocked: [[0, 0], [4, 0], [4, 2]],
        deadStyle: 'corner',
        items: [
          { shape: [[0, 1], [1, 1], [1, 0]], color: '#a8563f', label: '床单' },
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#6b8f71', label: '枕套' },
          { shape: [[3, 0], [2, 0], [2, 1], [1, 1], [0, 1]], color: '#b08968', label: '抹布' }
        ],
      },
    },
    {
      id: '5-6',
      name: '清点钥匙',
      prompt: '钥匙要对一遍数，再收进钥匙柜。',
      win: '钥匙收好了。多出来的那一把没有房号，齿口却磨得发亮。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            prompt: '交接清单：钥匙、现金、没做完的事。',
            steps: [
              { k: 'drop', label: '多出来的先塞抽屉' },
              { k: 'hang', label: '对完再挂回钥匙柜' },
              { k: 'count', label: '按房号逐个对' },
              { k: 'take', label: '先把钥匙都取下来' },
              { k: 'mix', label: '抓一把一起数' }
            ],
            correct: ['take', 'count', 'hang'],
          },
          {
            type: 'pack', cols: 4, rows: 3,
            prompt: '数完了。钥匙牌要一个个放进格子，别叠。',
            blocked: [[3, 0], [0, 2], [3, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#d8d1c0', label: '水壶' },
              { shape: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]], color: '#a8563f', label: '杯子' }
            ],
          }
        ]
      },
    },
    {
      id: '5-7',
      name: '门口的灯',
      prompt: '门口的灯接触不良，按亮了才能关门走出去。',
      win: '灯亮了。灯下的台阶上，有双鞋印，比你的小。',
      mech: { type: 'timing', hits: 3, windowPct: 11, speed: 33, windowCenter: 50 },
    },
    {
      id: '5-8',
      name: '把灯留一盏',
      prompt: '走之前留一盏灯：先把钥匙交了，再去关灯。',
      win: '灯留了一盏。前台的小夜灯，替你守着门。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '钥匙牌先收进抽屉，一格都别空着。',
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          },
          {
            type: 'seq',
            prompt: '钥匙牌收好了。走之前，灯要留一盏。',
            steps: [
              { k: 'check', label: '再拉一遍门把手' },
              { k: 'leave', label: '留一盏前台灯' },
              { k: 'all', label: '为了省电，全关了' },
              { k: 'run', label: '赶时间，门一带就走' },
              { k: 'lock', label: '确认反锁' }
            ],
            correct: ['leave', 'check', 'lock'],
          }
        ]
      },
    },
    {
      id: '5-9',
      name: '换班的门',
      prompt: '接班的已经在门口了：把登记簿收好，钥匙交出去，再把门锁上。',
      win: '门锁上了。门外的人说：「前辈，交给我吧。」',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 5, rows: 4,
            blocked: [[2, 1], [1, 2], [2, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[0, 0], [1, 0], [2, 0]], color: '#7f8c9b', label: '椅垫' },
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#d8d1c0', label: '窗台布' },
              { shape: [[0, 1], [1, 1], [1, 0], [2, 0], [3, 0]], color: '#a8563f', label: '桌面布' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 1], [2, 1]], color: '#6b8f71', label: '托盘' }
            ],
          },
          {
            type: 'timing',
            prompt: '登记簿收好了。钥匙交出去，手别抖。',
            hits: 3, windowPct: 11, speed: 34, windowCenter: 50,
          },
          {
            type: 'seq',
            prompt: '钥匙交出去了。最后的几分钟，说句话再走。',
            steps: [
              { k: 'all', label: '不等他进门就关灯' },
              { k: 'hand', label: '对他说一句「辛苦」' },
              { k: 'lock', label: '把门锁上再走' },
              { k: 'never', label: '十年后再也不回来' }
            ],
            correct: ['hand', 'lock'],
          }
        ]
      },
    },
    {
      id: '5-10',
      name: '天亮了',
      prompt: '天亮了，把最后一样东西放回原处，就可以下班了。',
      win: '天亮了。你走出门，回头看了一眼那块牌子——「拾光旅馆」。',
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

  SG.CH5 = { levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
