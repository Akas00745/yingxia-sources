const KEY = "girl_access_token";
let headers = $request.headers;
const auth = headers["Authorization"] || headers["authorization"] || "";

if (auth.length > 2700) {
  // Safari 登录后的完整 token，存起来
  if ($prefs.valueForKey(KEY) !== auth) {
    $prefs.setValueForKey(auth, KEY);
    $notify("5A相册", "token 已抓取保存", "现在去映匣看图即可");
  }
  $done({});
} else {
  // 映匣的请求（没 token 或 token 被截断），注入存好的完整 token
  const saved = $prefs.valueForKey(KEY);
  if (saved) headers["Authorization"] = saved;
  $done({ headers });
}
