// play.xhtml 的启动器：把 index.html 的原文塞进 iframe 的 srcdoc，让浏览器按 HTML 解析。
// 背景：jsDelivr 对 .html 返回 text/plain（浏览器会显示源码），对 .xhtml 返回 application/xhtml+xml。
(function () {
  var stage = document.getElementById('stage');
  var fail = function (msg) {
    document.body.textContent = '加载失败：' + msg + '（请刷新，或换用本地/局域网地址）';
  };
  if (!stage) return fail('找不到舞台容器');
  fetch('index.html', { cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(function (html) {
      stage.srcdoc = html;
    })
    .catch(function (e) {
      fail(e && e.message ? e.message : String(e));
    });
})();
