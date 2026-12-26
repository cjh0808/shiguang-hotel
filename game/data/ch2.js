/* 第 2 章关卡数据（由 tools/gen/build-chapter.mjs 从 tools/gen/spec-ch2.json 生成，勿手改）
 * 通过 globalThis.SG.CH2 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const LEVELS = [
    {
      id: '2-1',
      name: '换床单',
      prompt: '302 的床单要换，柜子里只剩这几件。',
      win: '换好了。枕头上有个凹痕——像有人整夜没动过。',
      mech: {
        type: 'pack', cols: 4, rows: 3,
        blocked: [[1, 1], [2, 1]],
        deadStyle: 'center',
        items: [
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#d8d1c0', label: '水壶' },
          { shape: [[0, 0], [0, 1], [1, 1]], color: '#a8563f', label: '杯子' },
          { shape: [[1, 1], [1, 0], [0, 0]], color: '#6b8f71', label: '托盘' }
        ],
      },
    },
    {
      id: '2-2',
      name: '送水与两只杯子',
      prompt: '送一壶水，和两只杯子。',
      win: '两只杯子摆好了。可客人只要了一壶水。',
      mech: {
        type: 'pack', cols: 4, rows: 4,
        blocked: [[2, 1], [1, 2]],
        deadStyle: 'center',
        items: [
          { shape: [[1, 1], [1, 0], [0, 0]], color: '#7f8c9b', label: '床单' },
          { shape: [[3, 1], [2, 1], [1, 1], [0, 1], [0, 0]], color: '#d8d1c0', label: '枕套' },
          { shape: [[1, 3], [1, 2], [1, 1], [1, 0], [0, 0]], color: '#a8563f', label: '抹布' }
        ],
      },
    },
    {
      id: '2-3',
      name: '敲门流程',
      prompt: '敲门的规矩：敲两下，等三秒，报了身份再刷卡进门。',
      win: '门开了条缝。里面没有脚步声，只有水声。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'wait', label: '等三秒' },
          { k: 'swipe', label: '刷卡进门' },
          { k: 'card-first', label: '直接刷卡' },
          { k: 'say', label: '说「客房服务」' },
          { k: 'push', label: '用力推门' },
          { k: 'knock', label: '敲两下门' }
        ],
        correct: ['knock', 'wait', 'say', 'swipe'],
      },
    },
    {
      id: '2-4',
      name: '走廊地灯',
      prompt: '走廊灯坏了一半，客人回来前得试亮。',
      win: '灯一盏盏亮起来，走廊尽头还是空着。',
      mech: { type: 'timing', hits: 2, windowPct: 15, speed: 30, windowCenter: 50 },
    },
    {
      id: '2-5',
      name: '收拾房间',
      prompt: '客人出门了。桌、椅、窗台的散件都收进柜子。',
      win: '收拾完，椅子像是刚被人坐过，还是温的。',
      mech: {
        type: 'pack', cols: 5, rows: 4,
        blocked: [[1, 1], [2, 1], [3, 1]],
        deadStyle: 'center',
        items: [
          { shape: [[0, 0], [0, 1], [0, 2]], color: '#b08968', label: '椅垫' },
          { shape: [[1, 1], [1, 0], [0, 0]], color: '#7f8c9b', label: '窗台布' },
          { shape: [[1, 0], [1, 1], [1, 2], [1, 3], [0, 3]], color: '#d8d1c0', label: '桌面布' },
          { shape: [[0, 1], [1, 1], [2, 1], [3, 1], [3, 0]], color: '#a8563f', label: '托盘' }
        ],
      },
    },
    {
      id: '2-6',
      name: '查房清单',
      prompt: '查房的规矩：先开窗，再换毛巾，擦完桌面最后关灯退出。',
      win: '单子打完了。浴巾是湿的，可客人说没洗过澡。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'light-first', label: '先关灯再干活' },
          { k: 'towel', label: '换毛巾' },
          { k: 'window', label: '开窗通风' },
          { k: 'wipe', label: '擦桌面' },
          { k: 'move-guest', label: '把客人的东西挪位置' },
          { k: 'leave', label: '关灯退出' }
        ],
        correct: ['window', 'towel', 'wipe', 'leave'],
      },
    },
    {
      id: '2-7',
      name: '半夜的脚步',
      prompt: '走廊尽头有人回来。灯要一盏一盏亮。',
      win: '你贴着门听。脚步停在 302 门口，又往回走了。',
      mech: { type: 'timing', hits: 3, windowPct: 14, speed: 30, windowCenter: 50 },
    },
    {
      id: '2-8',
      name: '送洗衣房',
      prompt: '换下的布草送洗衣房：先分开，再装车。',
      win: '推车满了。白床单里混着一只不属于旅馆的杯垫。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            prompt: '布草收下来了：先分色，再点数。',
            steps: [
              { k: 'mix', label: '把制服混进白的' },
              { k: 'towel', label: '毛巾' },
              { k: 'uniform', label: '制服' },
              { k: 'towel-first', label: '先塞毛巾' },
              { k: 'color', label: '彩布草' },
              { k: 'white', label: '白布草' }
            ],
            correct: ['white', 'color', 'towel', 'uniform'],
          },
          {
            type: 'pack', cols: 4, rows: 4,
            prompt: '布草分好了。推车只剩这点地方，全都得装进去。',
            blocked: [[1, 1], [2, 1], [1, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#d8d1c0', label: '床单' },
              { shape: [[0, 0], [0, 1], [0, 2]], color: '#a8563f', label: '枕套' },
              { shape: [[0, 0], [0, 1], [1, 1]], color: '#6b8f71', label: '抹布' },
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#b08968', label: '布草袋' }
            ],
          }
        ]
      },
    },
    {
      id: '2-9',
      name: '水管的回声',
      prompt: '302 的水管在响。先修，再等水压稳住。',
      win: '水压稳了。管道里传来很轻的一声，像有人敲门。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'pack', cols: 4, rows: 4,
            blocked: [[1, 1], [1, 2], [2, 2]],
            deadStyle: 'center',
            items: [
              { shape: [[0, 1], [1, 1], [1, 0]], color: '#7f8c9b', label: '床单' },
              { shape: [[1, 0], [0, 0], [0, 1]], color: '#d8d1c0', label: '枕套' },
              { shape: [[1, 1], [1, 0], [0, 0]], color: '#a8563f', label: '抹布' },
              { shape: [[0, 0], [1, 0], [2, 0]], color: '#6b8f71', label: '布草袋' }
            ],
          },
          {
            type: 'timing',
            prompt: '管道修好了。水压表在抖——等它稳。',
            hits: 3, windowPct: 13, speed: 32, windowCenter: 50,
          }
        ]
      },
    },
    {
      id: '2-10',
      name: '交班',
      prompt: '交班前，把前台收拾干净。',
      win: '东西都装好了。柜子最底下压着两只杯子，一只杯沿有口红印。',
      mech: {
        type: 'pack', cols: 3, rows: 3,
        blocked: [[2, 0]],
        deadStyle: 'corner',
        items: [
          { shape: [[0, 1], [1, 1], [1, 0]], color: '#b08968', label: '杯子' },
          { shape: [[0, 0], [0, 1], [0, 2], [1, 2]], color: '#7f8c9b', label: '托盘' }
        ],
      },
    }
  ];

  SG.CH2 = { levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
