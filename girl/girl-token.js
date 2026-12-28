// 5A相册 token 抓取/注入/自动续期 (v9)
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

function qparam(url, name) {
  const m = url.match(new RegExp("[?&]" + name + "=([^&]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}
function silentRelogin() {
  const cookie = $prefs.valueForKey(CKEY);
  if (!cookie) { diag = "无登录状态"; return Promise.resolve(""); }
  const appInfo = $prefs.valueForKey("girl_yiove_app");
  if (!appInfo) { diag = "未保存应用信息,请在Safari登录一次5A"; return Promise.resolve(""); }
  diag = "";
  const opts = { redirection: false };
  return $task.fetch({ url: "https://girl-api.iaaaaa.com/auth/login", headers: { "User-Agent": UA }, opts })
    .then((r1) => {
      const loc = headerOf(r1, "location");
      diag += "0:" + statusOf(r1) + " ";
      if (!loc) throw new Error("no authorize url");
      const body = JSON.parse(appInfo);
      const qs = "clientId=" + encodeURIComponent(qparam(loc, "client_id")) +
        "&responseType=" + encodeURIComponent(qparam(loc, "response_type") || "code") +
        "&redirectUri=" + encodeURIComponent(qparam(loc, "redirect_uri")) +
        "&type=" + encodeURIComponent(body.type || "login") +
        "&scope=" + encodeURIComponent(qparam(loc, "scope")) +
        "&state=" + encodeURIComponent(qparam(loc, "state"));
      return $task.fetch({
        url: "https://auth.yiove.com/api/login?" + qs,
        method: "POST",
        headers: { "User-Agent": UA, "Cookie": cookie, "Content-Type": "application/json", "Referer": loc },
        body: JSON.stringify(body),
        opts
      }).then((r2) => ({ r2, state: qparam(loc, "state") }));
    })
    .then(({ r2, state }) => {
      diag += "1:" + statusOf(r2) + " ";
      const setC = headerOf(r2, "set-cookie");
      if (setC) $prefs.setValueForKey(mergeCookie(cookie, setC), CKEY);
      let code = "";
      try {
        const data = JSON.parse(r2.body);
        const m = (r2.body || "").match(/[?&]code=([A-Za-z0-9._-]+)/);
        code = m ? m[1] : (typeof data.data === "string" && /^[A-Za-z0-9._-]{10,}$/.test(data.data) ? data.data : "");
        if (!code) {
          const shape = ["data", "data2", "data3"].map((k) => k + ":" + (typeof data[k]) + (typeof data[k] === "string" ? data[k].length : "")).join(",");
          diag += "shape:" + shape + " keys:" + Object.keys(data).join(",") + " ";
        }
      } catch (e) { diag += "非JSON "; }
      if (!code) throw new Error("no code");
      return $task.fetch({
        url: "https://girl-api.iaaaaa.com/auth/callback?code=" + encodeURIComponent(code) + "&state=" + encodeURIComponent(state),
        headers: { "User-Agent": UA, "Referer": "https://girl.iaaaaa.com/" },
        opts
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
  if ($request.url.indexOf("/api/login") !== -1 && $request.body) {
    try {
      const b = JSON.parse($request.body);
      if (b.application) {
        const info = JSON.stringify({ application: b.application, organization: b.organization || "", language: b.language || "zh", type: b.type || "login" });
        if ($prefs.valueForKey("girl_yiove_app") !== info) {
          $prefs.setValueForKey(info, "girl_yiove_app");
          $notify("5A相册", "已保存自动续期信息", "现在打开映匣即可验证续期");
        }
      }
    } catch (e) {}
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
    if (saved && exp > Date.now() + 6900000) {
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
