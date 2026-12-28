// 5A相册 token 抓取/注入/自动续期 (v3)
// 规则1: ^https://girl-api\.iaaaaa\.com/ url script-request-header girl-token.js
// 规则2: ^https://girl-api\.iaaaaa\.com/auth/callback url script-response-body girl-token.js
// 规则3: ^https://auth\.yiove\.com/ url script-request-header girl-token.js
// MitM hostname 需包含: girl-api.iaaaaa.com, auth.yiove.com
const KEY = "girl_access_token";
const RKEY = "girl_refresh_token";
const CKEY = "girl_yiove_cookie";
const CLIENT_ID = "96a872006b10875c7c03";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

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
function headerOf(resp, name) {
  const h = resp.headers || {};
  for (const k in h) if (k.toLowerCase() === name) return h[k];
  return "";
}

// 用 Yiove 登录状态静默换新 token，成功返回 "Bearer xxx"，失败返回 ""
function silentRelogin() {
  const cookie = $prefs.valueForKey(CKEY);
  if (!cookie) return Promise.resolve("");
  const opts = { redirection: false };
  return $task.fetch({ url: "https://girl-api.iaaaaa.com/auth/login", headers: { "User-Agent": UA }, opts })
    .then((r1) => {
      const loc = headerOf(r1, "location");
      if (!loc) throw new Error("no authorize url");
      return $task.fetch({ url: loc, headers: { "User-Agent": UA, "Cookie": cookie }, opts });
    })
    .then((r2) => {
      const loc = headerOf(r2, "location");
      const m = loc.match(/[?&]code=([^&]+)/);
      const s = loc.match(/[?&]state=([^&]+)/);
      if (!m || !s) throw new Error("session expired");
      return $task.fetch({
        url: "https://girl-api.iaaaaa.com/auth/callback?code=" + m[1] + "&state=" + s[1],
        headers: { "User-Agent": UA, "Referer": "https://girl.iaaaaa.com/" }, opts
      });
    })
    .then((r3) => {
      const data = JSON.parse(r3.body);
      if (!data.access_token) throw new Error("no token");
      if (data.refresh_token) $prefs.setValueForKey(data.refresh_token, RKEY);
      return "Bearer " + data.access_token;
    })
    .catch(() => "");
}

if (typeof $response !== "undefined" && $response.body) {
  try {
    const data = JSON.parse($response.body);
    const at = data.access_token || data.accessToken || "";
    const rt = data.refresh_token || data.refreshToken || "";
    if (at) $prefs.setValueForKey("Bearer " + at, KEY);
    if (rt) $prefs.setValueForKey(rt, RKEY);
    const exp = jwtExp(at);
    $notify("5A相册", rt ? "已抓到长期凭证，可自动续期" : "短期凭证已保存（2小时）",
      exp ? "有效到 " + fmt(exp) + "，过期后脚本会尝试自动续期" : "");
  } catch (e) {}
  $done({});
} else if ($request.url.indexOf("auth.yiove.com") !== -1) {
  // 抓 Yiove 登录状态 Cookie（只存本地，用于静默续期）
  const cookie = $request.headers["Cookie"] || $request.headers["cookie"] || "";
  if (cookie && $prefs.valueForKey(CKEY) !== cookie) {
    $prefs.setValueForKey(cookie, CKEY);
    $notify("5A相册", "已保存登录状态", "凭证过期后将自动续期，无需再登录");
  }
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
    if (saved && exp > Date.now() + 300000) {
      headers["Authorization"] = saved;
      $done({ headers });
    } else {
      silentRelogin().then((fresh) => {
        if (fresh) {
          $prefs.setValueForKey(fresh, KEY);
          headers["Authorization"] = fresh;
          $notify("5A相册", "凭证已自动续期", "有效到 " + fmt(jwtExp(fresh)));
        } else {
          if (saved) headers["Authorization"] = saved;
          $notify("5A相册", "自动续期失败", "请在 Safari 重新登录一次 5A");
        }
        $done({ headers });
      });
    }
  }
}
