// 5A相册 token 抓取/注入/自动续期 (v5 诊断版)
// 规则1: ^https://girl-api\.iaaaaa\.com/ url script-request-header girl-token.js
// 规则2: ^https://girl-api\.iaaaaa\.com/auth/callback url script-response-body girl-token.js
// 规则3: ^https://auth\.yiove\.com/ url script-request-header girl-token.js
// MitM hostname 需包含: girl-api.iaaaaa.com, auth.yiove.com
const KEY = "girl_access_token";
const RKEY = "girl_refresh_token";
const CKEY = "girl_yiove_cookie";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
let diag = "";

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
function statusOf(resp) { return resp.statusCode || resp.status || "?"; }
function absUrl(loc, base) {
  if (/^https?:\/\//.test(loc)) return loc;
  const m = base.match(/^(https?:\/\/[^\/]+)/);
  if (loc.charAt(0) === "/") return m[1] + loc;
  return base.replace(/\/[^\/]*$/, "/") + loc;
}
function mergeCookie(jar, setCookie) {
  if (!setCookie) return jar;
  const first = String(setCookie).split(";")[0].trim();
  const name = first.split("=")[0];
  if (!name) return jar;
  const parts = jar ? jar.split(/;\s*/) : [];
  const kept = parts.filter((p) => p.split("=")[0] !== name);
  kept.push(first);
  return kept.join("; ");
}

// 手动跟随重定向链，沿途收集 code/state，合并 Set-Cookie
function follow(url, cookie, depth) {
  const opts = { redirection: false };
  return $task.fetch({ url, headers: { "User-Agent": UA, "Cookie": cookie, "Referer": "https://girl.iaaaaa.com/" }, opts })
    .then((r) => {
      const loc = headerOf(r, "location");
      const host = (url.match(/^https?:\/\/([^\/]+)/) || [])[1] || "";
      diag += depth + ":" + statusOf(r) + "@" + host + " ";
      cookie = mergeCookie(cookie, headerOf(r, "set-cookie"));
      const cm = loc.match(/[?&]code=([^&]+)/);
      const sm = loc.match(/[?&]state=([^&]+)/);
      if (cm && sm) return { code: cm[1], state: sm[1], cookie };
      if (loc && depth < 6) return follow(absUrl(loc, url), cookie, depth + 1);
      return { code: "", state: "", cookie, body: r.body || "" };
    });
}

function silentRelogin() {
  const cookie = $prefs.valueForKey(CKEY);
  if (!cookie) { diag = "无登录状态"; return Promise.resolve(""); }
  diag = "";
  return follow("https://girl-api.iaaaaa.com/auth/login", cookie, 0)
    .then((res) => {
      if (res.cookie && res.cookie !== cookie) $prefs.setValueForKey(res.cookie, CKEY);
      if (!res.code) throw new Error("no code");
      return $task.fetch({
        url: "https://girl-api.iaaaaa.com/auth/callback?code=" + res.code + "&state=" + res.state,
        headers: { "User-Agent": UA, "Referer": "https://girl.iaaaaa.com/" },
        opts: { redirection: false }
      });
    })
    .then((r) => {
      diag += "cb:" + statusOf(r);
      const data = JSON.parse(r.body);
      if (!data.access_token) throw new Error("no token");
      if (data.refresh_token) $prefs.setValueForKey(data.refresh_token, RKEY);
      return "Bearer " + data.access_token;
    })
    .catch((e) => { diag += " err:" + (e && e.message ? e.message : e); return ""; });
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
  const cookie = $request.headers["Cookie"] || $request.headers["cookie"] || "";
  if (cookie && $prefs.valueForKey(CKEY) !== cookie) {
    $prefs.setValueForKey(cookie, CKEY);
    $notify("5A相册", "已保存登录状态", "凭证过期后将自动续期，无需再登录");
  }
  const yauth = $request.headers["Authorization"] || $request.headers["authorization"] || "";
  if (yauth && $prefs.valueForKey("girl_yiove_auth") !== yauth) {
    $prefs.setValueForKey(yauth, "girl_yiove_auth");
    $notify("5A诊断", "抓到 yiove 令牌", "长度 " + yauth.length + " 路径 " + $request.url.split("?")[0].split("/").slice(3).join("/"));
  }
  if ($request.url.indexOf("/api/") !== -1) {
    $notify("5A诊断", "yiove接口", ($request.method || "") + " " + $request.url.split("?")[0].split("/").slice(3).join("/"));
  }
  if ($request.url.indexOf("/api/login") !== -1) {
    let keys = "";
    try { keys = Object.keys(JSON.parse($request.body || "{}")).join(","); } catch (e) { keys = "非JSON"; }
    const q = ($request.url.split("?")[1] || "").split("&").map((s) => s.split("=")[0]).join(",");
    $notify("5A诊断", "登录请求结构", "参数:" + q + " 字段:" + keys);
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
          $notify("5A相册", "自动续期失败", diag + " 请截图发我排查");
        }
        $done({ headers });
      });
    }
  }
}
