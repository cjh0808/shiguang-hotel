/* 全作文本（结局屏 + 可选章卡），由 tools/gen/apply-text.mjs 从 text/story.json 回填
 * 外部模型只改 text/story.json，不要手改这个文件。
 * 槽位：title / opener / note（每个都有字数上限，见 docs/13）
 */
(function (root) {
  'use strict';
  const SG = root.SG = root.SG || {};

  SG.FINALE = {
    title: '拾光旅馆 · 天亮了',
    opener: '天亮了。你把登记簿收好，钥匙交出去，留了一盏前台灯。出门时他说：「前辈，交给我吧。」',
    note: '旅馆还在营业，只是换了一个人守夜。和你来的时候一样。',
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
