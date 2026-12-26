/* 第 3 章关卡数据（由 tools/gen/build-chapter.mjs 从 tools/gen/spec-ch3.json 生成，勿手改）
 * 通过 globalThis.SG.CH3 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const LEVELS = [
    {
      id: '3-1',
      name: '关窗防雨',
      prompt: '雨要灌进走廊，先把窗台的布草收起来。',
      win: '走廊不进水了。可 302 的窗，一直没关。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 3, rows: 3,
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          },
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '窗关好了。地上还湿着一块——拖把间只剩这点地方。',
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          }
        ]
      },
    },
    {
      id: '3-2',
      name: '401 的伞',
      prompt: '401 的客人要借伞，伞在储藏室最里面。',
      win: '伞留在门口了。客人没开门，只隔着门说：不用伞，只是想让你走一遍这条走廊。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 4, rows: 3,
            blocked: [[0, 0], [3, 0], [3, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[0, 0], [0, 1], [1, 1]], color: '#6b8f71', label: '水壶' },
              { shape: [[3, 0], [2, 0], [2, 1], [1, 1], [0, 1]], color: '#b08968', label: '杯子' }
            ],
          },
          {
            type: 'seq',
            prompt: '储藏室的规矩：关灯，锁门，最后在借物本上记一笔。',
            steps: [
              { k: 'walk', label: '拿伞就走' },
              { k: 'close', label: '关门' },
              { k: 'ledger', label: '在借物本上记一笔' },
              { k: 'lock', label: '落锁' },
              { k: 'skip', label: '锁了门，本子明天再记' }
            ],
            correct: ['close', 'lock', 'ledger'],
          }
        ]
      },
    },
    {
      id: '3-3',
      name: '报修流程',
      prompt: '402 的窗关不上，得按报修流程走。',
      win: '单子递上去了。维修说，这扇窗上周刚修过。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            steps: [
              { k: 'lead', label: '报给领班' },
              { k: 'photo', label: '拍下窗框的样子' },
              { k: 'skip-lead', label: '跳过领班直接叫维修' },
              { k: 'form', label: '填报修单' },
              { k: 'fix', label: '自己先试着掰一下' }
            ],
            correct: ['photo', 'form', 'lead'],
          },
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '单子报了。维修工具先放回柜子，别摊在地上。',
            blocked: [[2, 0]],
            deadStyle: 'corner',
            items: [
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#d8d1c0', label: '杯子' },
              { shape: [[2, 1], [1, 1], [0, 1], [0, 0]], color: '#a8563f', label: '托盘' }
            ],
          }
        ]
      },
    },
    {
      id: '3-4',
      name: '漏雨接水',
      prompt: '三楼在漏雨，接水桶晃得厉害。',
      win: '水接住了。天花板上的水印，像一只按下去的手。',
      mech: {
        type: 'combo',
        stages: [
          { type: 'timing', hits: 2, windowPct: 15, speed: 30, windowCenter: 50 },
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '水接住了。湿的毛巾堆在门口，得收回去。',
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          }
        ]
      },
    },
    {
      id: '3-5',
      name: '安置住客',
      prompt: '203 的客人被雨困回来，得安顿。',
      win: '房间开好了。他说住一晚，登记时写了三晚。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 3, rows: 3,
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          },
          {
            type: 'seq',
            prompt: '房间开好了。交接单要填清楚：是谁、住几天。',
            steps: [
              { k: 'blank', label: '备注空着，回头再说' },
              { k: 'nights', label: '填住几晚' },
              { k: 'room', label: '填房号' },
              { k: 'sign', label: '让客人签字' },
              { k: 'key', label: '先把钥匙给他' }
            ],
            correct: ['room', 'nights', 'sign'],
          }
        ]
      },
    },
    {
      id: '3-6',
      name: '电梯里有人',
      prompt: '电梯卡在二楼，里面有人。',
      win: '人出来了。他说电梯里一直有第二个人在喘气。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            prompt: '门被反锁了。越急，越容易把顺序做反。',
            steps: [
              { k: 'alarm', label: '按警铃' },
              { k: 'pry', label: '拿工具撬门' },
              { k: 'calm', label: '隔着门喊话，让他别动' },
              { k: 'climb', label: '让他自己爬出来' },
              { k: 'wait', label: '守在门口等' }
            ],
            correct: ['calm', 'alarm', 'wait'],
          },
          {
            type: 'timing',
            prompt: '人出来了。电梯的水位警告还在闪——盯着它。',
            hits: 2, windowPct: 15, speed: 30, windowCenter: 50,
          }
        ]
      },
    },
    {
      id: '3-7',
      name: '走廊停电',
      prompt: '配电箱跳了，走廊只剩应急灯。',
      win: '电来了。应急灯还亮着，开关在没人碰的位置。',
      mech: {
        type: 'combo',
        stages: [
          { type: 'timing', hits: 2, windowPct: 15, speed: 30, windowCenter: 50 },
          {
            type: 'seq',
            prompt: '电来了。应急灯的开关要复位，不然明天还亮。',
            steps: [
              { k: 'none', label: '灯亮了就行，不记' },
              { k: 'all', label: '把所有闸一起推上去' },
              { k: 'log', label: '在值班本上记一笔' },
              { k: 'panel', label: '打开配电箱' },
              { k: 'reset', label: '把跳掉的闸推回去' }
            ],
            correct: ['panel', 'reset', 'log'],
          }
        ]
      },
    },
    {
      id: '3-8',
      name: '一楼的行李',
      prompt: '一楼的行李被雨打湿了，得先挪进库房。',
      win: '行李挪完了。最底下那只箱子，标签写着 413。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 4, rows: 4,
            blocked: [[1, 1], [2, 1], [2, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#d8d1c0', label: '床单' },
              { shape: [[0, 0], [0, 1], [0, 2]], color: '#a8563f', label: '枕套' },
              { shape: [[1, 0], [0, 0], [0, 1]], color: '#6b8f71', label: '抹布' },
              { shape: [[0, 0], [0, 1], [1, 1]], color: '#b08968', label: '布草袋' }
            ],
          },
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '大件进去了。零碎的雨伞和鞋，塞最后一格。',
            blocked: [[2, 0]],
            deadStyle: 'corner',
            items: [
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#d8d1c0', label: '杯子' },
              { shape: [[2, 1], [1, 1], [0, 1], [0, 0]], color: '#a8563f', label: '托盘' }
            ],
          }
        ]
      },
    },
    {
      id: '3-9',
      name: '电梯里的雨声',
      prompt: '电梯井里有水声，像有人在下面走。',
      win: '水抽干了。井底空着，只有一串从下往上的脚印。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 4, rows: 4,
            blocked: [[1, 1], [1, 2], [2, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#a8563f', label: '床单' },
              { shape: [[0, 0], [0, 1], [0, 2], [1, 2]], color: '#6b8f71', label: '枕套' },
              { shape: [[3, 0], [2, 0], [1, 0], [0, 0], [0, 1]], color: '#b08968', label: '抹布' }
            ],
          },
          {
            type: 'timing',
            prompt: '泵在抽水。水压表在抖——等它稳住。',
            hits: 3, windowPct: 12, speed: 32, windowCenter: 50,
          }
        ]
      },
    },
    {
      id: '3-10',
      name: '交班',
      prompt: '雨停了。交班前把前台的湿东西收干净。',
      win: '早班来了。登记簿翻到最后一页，多出一行：413 房，已入住。楼只有三层。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 3, rows: 3,
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          },
          {
            type: 'pack', cols: 3, rows: 3,
            prompt: '就剩抹布和登记簿了。放回原位。',
            blocked: [[2, 2]],
            deadStyle: 'corner',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#b08968', label: '杯子' },
              { shape: [[0, 2], [0, 1], [0, 0], [1, 0]], color: '#7f8c9b', label: '托盘' }
            ],
          }
        ]
      },
    }
  ];

  SG.CH3 = { levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
