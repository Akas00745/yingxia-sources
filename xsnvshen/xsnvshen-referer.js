// 秀色女神原图 Referer 注入（Quantumult X script-request-header）
// 匹配: ^https://img\.xsnvshen\.com/album/
// MitM hostname 需包含 img.xsnvshen.com
(function () {
  var headers = $request.headers || {};
  var m = $request.url.match(/\/album\/\d+\/(\d+)\//);
  if (m) {
    headers["Referer"] = "https://m.xsnvshen.com/album/" + m[1];
  }
  $done({ headers: headers });
})();
