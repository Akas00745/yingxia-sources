// 5A相册 token 抓取/注入/自动刷新 (v2)
// 规则1: ^https://girl-api\.iaaaaa\.com/ url script-request-header girl-token.js
// 规则2: ^https://girl-api\.iaaaaa\.com/auth/callback url script-response-body girl-token.js
const KEY = "girl_access_token";
const RKEY = "girl_refresh_token";
const CLIENT_ID = "96a872006b10875c7c03";

function b64decode(s) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let str = s.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  let out = "";
  for (let i = 0; i < str.length; i += 4) {
    const a = chars.indexOf(str[i]), b = chars.indexOf(str[i + 1]);
    const c = str[i + 2] === "=" ? 64 : chars.indexOf(str[i + 2]);
    const d = str[i + 3] === "=" ? 64 : chars.indexOf(str[i + 3]);
    out += String.fromCharCode((a << 2) | (b >> 4));
    if (c !== 64) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (d !== 64) out += String.fromCharCode(((c & 3) << 6) | d);
  }
  return out;
}
function jwtExp(token) {
  try {
    const p = token.replace(/^Bearer\s+/i, "").split(".")[1];
    const json = JSON.parse(b64decode(p));
    return json.exp ? json.exp * 1000 : 0;
  } catch (e) { return 0; }
}
function fmt(ts) {
  const d = new Date(ts);
  const pad = (n) => (n < 10 ? "0" : "") + n;
  return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

if (typeof $response !== "undefined" && $response.body) {
  // 登录回调响应：抓 access_token 和 refresh_token（如果有）
  try {
    const data = JSON.parse($response.body);
    const at = data.access_token || data.accessToken || "";
    const rt = data.refresh_token || data.refreshToken || "";
    if (at) $prefs.setValueForKey("Bearer " + at, KEY);
    if (rt) $prefs.setValueForKey(rt, RKEY);
    const exp = jwtExp(at);
    $notify("5A相册", rt ? "已抓到长期凭证，可自动续期" : "只抓到短期凭证，无长期凭证",
      exp ? "当前凭证有效到 " + fmt(exp) : "");
  } catch (e) {}
  $done({});
} else {
  const headers = $request.headers;
  const auth = headers["Authorization"] || headers["authorization"] || "";
  if (auth.length > 2700) {
    if ($prefs.valueForKey(KEY) !== auth) {
      $prefs.setValueForKey(auth, KEY);
      const exp = jwtExp(auth);
      $notify("5A相册", "token 已抓取保存", exp ? "有效到 " + fmt(exp) : "现在去映匣看图即可");
    }
    $done({});
  } else {
    const saved = $prefs.valueForKey(KEY);
    const exp = saved ? jwtExp(saved) : 0;
    const rt = $prefs.valueForKey(RKEY);
    if (saved && exp > Date.now() + 60000) {
      headers["Authorization"] = saved;
      $done({ headers });
    } else if (rt) {
      // 凭证过期且有长期凭证：自动续期
      $task.fetch({
        url: "https://auth.yiove.com/api/login/oauth/refresh_token",
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=refresh_token&client_id=" + CLIENT_ID +
              "&refresh_token=" + encodeURIComponent(rt)
      }).then((resp) => {
        try {
          const data = JSON.parse(resp.body);
          const at = data.access_token || "";
          if (at) {
            $prefs.setValueForKey("Bearer " + at, KEY);
            if (data.refresh_token) $prefs.setValueForKey(data.refresh_token, RKEY);
            headers["Authorization"] = "Bearer " + at;
            $notify("5A相册", "凭证已自动续期", "有效到 " + fmt(jwtExp(at)));
          } else if (saved) {
            headers["Authorization"] = saved;
            $notify("5A相册", "自动续期失败", "请在 Safari 打开相册刷新一次");
          }
        } catch (e) { if (saved) headers["Authorization"] = saved; }
        $done({ headers });
      }, () => { if (saved) headers["Authorization"] = saved; $done({ headers }); });
    } else {
      if (saved) headers["Authorization"] = saved;
      $done({ headers });
    }
  }
}
