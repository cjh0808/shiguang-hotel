/* 第 1 章关卡数据（从 tools/prototype/levels.js 原样复制，只读参考）
 * 通过 globalThis.SG.CH1 暴露给浏览器与 Node 测试。
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  const S = {
    i2: [[0, 0], [1, 0]],
    i3: [[0, 0], [1, 0], [2, 0]],
    i4: [[0, 0], [1, 0], [2, 0], [3, 0]],
    o4: [[0, 0], [1, 0], [0, 1], [1, 1]],
    t4: [[0, 0], [1, 0], [2, 0], [1, 1]],
    l3: [[0, 0], [1, 0], [0, 1]],
    l4: [[0, 0], [0, 1], [0, 2], [1, 2]],
    l4b: [[0, 0], [1, 0], [0, 1], [0, 2]],
    s4: [[0, 0], [1, 0], [1, 1], [2, 1]],
    u4: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  };

  const LEVELS = [
    {
      id: '1-1',
      name: '交接班',
      prompt: '夜里十一点，你刚接班。抽屉只剩这么点空，角落里还压着台灯底座。',
      win: '箱子封好了。抽屉最里面压着张字条：「2103 房间的客人——」后半句被水浸开。',
      mech: {
        type: 'pack', cols: 3, rows: 3,
        blocked: [[1, 2]],
        items: [
          { shape: S.o4, color: '#b08968', label: '房卡盒' },
          { shape: S.i3, color: '#d8d1c0', label: '登记簿' },
        ],
      },
    },
    {
      id: '1-2',
      name: '302 的行李',
      prompt: '302 的客人寄了一箱东西。窄柜里垫着三块隔板，剩下的空当不多。',
      win: '行李装好了。箱侧的机场行李条写着另一个城市，日期是三天后。',
      mech: {
        type: 'pack', cols: 4, rows: 3,
        blocked: [[1, 1], [3, 0], [2, 1]],
        items: [
          { shape: S.l4, color: '#b08968', label: '皮箱' },
          { shape: S.i4, color: '#7f8c9b', label: '雨伞' },
        ],
      },
    },
    {
      id: '1-3',
      name: '关灯',
      prompt: '打烊。走廊尽头那间还亮着。',
      rule: '招牌 → 前台 → 大堂（走廊那盏留着，别碰）',
      win: '灯都关完了。走廊尽头的门底下，多了一条影子。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'sign', label: '关门口的招牌灯' },
          { k: 'front', label: '关前台的顶灯' },
          { k: 'corr', label: '把走廊壁灯也全关掉' },
          { k: 'hall', label: '关大堂的吊灯' },
        ],
        correct: ['sign', 'front', 'hall'],
      },
    },
    {
      id: '1-4',
      name: '一壶茶',
      prompt: '大堂里那位客人点了茶，一直不说话。水汽顶起壶盖的那一瞬，端下来。',
      win: '你把茶放下。他点了点头，指了指登记簿，又摇了摇头。',
      mech: { type: 'timing', hits: 1, windowPct: 20, speed: 22 },
    },
    {
      id: '1-5',
      name: '备用床单',
      prompt: '储藏间最上层只剩一条缝，还有三个角是被柜子钉死的。备用的东西都得进去。',
      win: '被单数好了，三床。今晚登记簿上只有一位客人。',
      mech: {
        type: 'pack', cols: 5, rows: 3,
        blocked: [[1, 2], [3, 1], [1, 0]],
        items: [
          { shape: S.l4b, color: '#d8d1c0', label: '被单' },
          { shape: S.i3, color: '#a8563f', label: '枕芯' },
          { shape: S.t4, color: '#6b8f71', label: '毛毯' },
        ],
      },
    },
    {
      id: '1-6',
      name: '换灯泡',
      prompt: '走廊那盏灯闪了。只有一根凳子，只有一只手。',
      rule: '断总闸 → 搬凳子 → 拧下旧的 → 装上新的（工具箱明天再翻）',
      win: '灯灭的那几秒，你听见有人上楼。等你按亮，楼梯口没有人。',
      mech: {
        type: 'seq',
        steps: [
          { k: 'rag', label: '先把抽屉一个个拉开找工具' },
          { k: 'power', label: '关总闸' },
          { k: 'stool', label: '搬凳子' },
          { k: 'old', label: '拧下旧灯泡' },
          { k: 'new', label: '装上新灯泡' },
        ],
        correct: ['power', 'stool', 'old', 'new'],
      },
    },
    {
      id: '1-7',
      name: '收床单',
      prompt: '要下雨了。天台晾着两床单，你只有两只手。',
      win: '床单收回来了。有一床不是你发出去的。',
      mech: { type: 'timing', hits: 3, windowPct: 14, speed: 30 },
    },
    {
      id: '1-8',
      name: '查 302',
      prompt: '302 没人应门。钥匙在你手里。先把该看的看完，再把散的东西归位。',
      win: '被褥是热的。窗开着，可今晚没风。',
      mech: {
        type: 'combo',
        stages: [
          {
            type: 'seq',
            steps: [
              { k: 'bag', label: '先翻客人的行李' },
              { k: 'knock', label: '敲门' },
              { k: 'light', label: '开灯' },
              { k: 'window', label: '看窗是不是开着' },
              { k: 'cup', label: '把杯子归位' },
              { k: 'cab', label: '看柜子里的东西' },
            ],
            correct: ['knock', 'light', 'window', 'cab'],
          },
          {
            type: 'pack', cols: 4, rows: 4,
            prompt: '看完了。散在柜子上的东西得归回原位——剩下的空格不多了。',
            blocked: [[0, 0], [1, 2], [2, 1]],
            items: [
              { shape: S.l3, color: '#a8563f', label: '便签本' },
              { shape: S.i4, color: '#7f8c9b', label: '抽屉隔条' },
              { shape: S.u4, color: '#b08968', label: '晾衣架' },
            ],
          },
        ],
      },
    },
    {
      id: '1-9',
      name: '退房结账',
      prompt: '有人要退房。章要在该落的时候落，账要归到对的格子里——柜台角上是钉死的。',
      win: '账结清了。签名那一笔很稳，像照着别人的名字练了很多遍。',
      mech: {
        type: 'combo',
        stages: [
          { type: 'timing', hits: 2, windowPct: 11, speed: 32 },
          {
            type: 'pack', cols: 4, rows: 4,
            prompt: '章盖下了。柜台剩下的格子只够三件东西，慢慢挪。',
            blocked: [[2, 1], [2, 2], [0, 3]],
            items: [
              { shape: S.l4, color: '#b08968', label: '行李' },
              { shape: S.s4, color: '#7f8c9b', label: '折叠椅' },
              { shape: S.i4, color: '#d8d1c0', label: '账单夹' },
            ],
          },
        ],
      },
    },
    {
      id: '1-10',
      name: '交班',
      prompt: '天快亮了。登记簿要塞进保险柜，和那些不该丢的东西放在一起。',
      win: '交接完了。保险柜最底下，撕掉的那一页背面写着：「这间旅馆，从来不止一位夜班。」',
      mech: {
        type: 'pack', cols: 3, rows: 3,
        blocked: [[0, 0]],
        items: [
          { shape: S.t4, color: '#b08968', label: '印章托盘' },
          { shape: S.i3, color: '#d8d1c0', label: '登记簿' },
        ],
      },
    },
  ];

  SG.CH1 = { shapes: S, levels: LEVELS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
