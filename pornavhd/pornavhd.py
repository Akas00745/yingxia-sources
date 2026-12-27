# -*- coding: utf-8 -*-
"""PornavHD (pornavhd.com) TVBox Python spider for Yingxia. v7

Categories (first row) = site menu; filters (second row) = site sort tabs.
Detail page: category/publisher tags become clickable capsules
(vod_class + vod_tag_ids, vod_actor credit links -> source categories),
related videos become the episode list under the player.
Playback: the feature lives in an embedded StreamOrigin player iframe
(video.playerrecord.cfd/e/<id>; the detail page itself has no <video>).
That player's initial so-play JSON deliberately carries empty hls/mp4:
the signed stream is only released after the page registers its view
token (POST embedorigin.cc/app/v1/play/<id>/beat) and re-requests the
embed page with the ad token plus a k checksum computed by the f
function shipped in the JSON. Sniffing therefore times out; v6 speaks
that protocol directly and returns the signed HLS master (parse:0).
Verified end-to-end from the dev machine on 2026-12-28. On device the
signed master still would not play (v6): its segments are MPEG-TS byte
ranges of extension-less Drive files behind a PNG header, the master
declares no CODECS, and EXTINF exceeds TARGETDURATION. v7 therefore
serves the stream through the spider proxy with a repaired playlist
(no byte ranges, segments forwarded as video/mp2t, probed CODECS,
fixed target duration); the backup line keeps the direct master.
Ad widgets
(creative.whitetrafsa.com etc.) are never followed or sniffed.
The site sits behind Cloudflare; Yingxia's Python host relays CF checks
through the app web view, so plain requests here work on device.
"""
import re
import json
import time
import random
import base64
import html as html_lib
from urllib.parse import quote, unquote, urlencode, urljoin, urlparse

from base.spider import Spider


class Spider(Spider):
    HOST = "https://pornavhd.com"
    UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
          "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 "
          "Mobile/15E148 Safari/604.1")

    CATEGORIES = [
        ("home", "Home", ["/"]),
        ("live", "라이브캠", []),
        ("onlyfans", "Onlyfans", ["/category/onlyfans/", "/onlyfans/"]),
        ("twitter", "Twitter", ["/category/twitter/", "/twitter/"]),
        ("fc2ppv", "FC2 PPV", ["/category/fc2-ppv/", "/fc2-ppv/", "/category/fc2ppv/"]),
        ("sexbjcam", "sexBJcam", []),
        ("stripchat", "FREE Stripchat", []),
    ]
    EXTERNAL = {
        "live": ("라이브캠 (外部直播)", "https://sexbjcam.com/"),
        "sexbjcam": ("sexBJcam (外部站点)", "https://sexbjcam.com/"),
        "stripchat": ("FREE Stripchat (外部直播)", "https://stripchat.com/"),
    }
    SORTS = [
        ("Newest", "newest"),
        ("Best", "best"),
        ("Most viewed", "most-viewed"),
        ("Longest", "longest"),
        ("Random", "random"),
    ]
    # URL fragments that mark an ad / promo / preview clip, never the feature
    AD_MARKERS = (
        "preview", "trailer", "teaser", "promo", "banner", "advert",
        "/ads/", "ads.", "adserver", "exoclick", "trafficjunky",
        "doubleclick", "popads", "juicyads", "plugrush", "hilltopads",
        "clickadu", "adsterra", "stripchat", "chaturbate", "sexbjcam",
        "livecam", "live-cam", "camgirl", "banner_video", "preroll",
        "pre-roll", "vast", "thumb_video", "hover_preview",
        "whitetrafsa", "greentrafsa", "traffic", "widget", "syndication",
        "exosrv", "popcash", "propeller", "monetag", "richads",
        "admaven", "evadav", "interstitial", "outstream", "instream",
        "vpaid", "300x250", "728x90", "160x600", "small_video",
        "dispatchvirginityblueberry", "dispatch", "popunder", "pop-under",
    )

    def getName(self):
        return "PornavHD"

    def init(self, extend=""):
        self._page_cache = {}
        self._path_cache = {}

    # ---------- helpers ----------
    def _headers(self, referer=None):
        return {"User-Agent": self.UA, "Referer": referer or (self.HOST + "/")}

    def _get(self, url, timeout=12, referer=None):
        cache = getattr(self, "_page_cache", None)
        if cache is None:
            cache = self._page_cache = {}
        if url in cache:
            return cache[url]
        text = ""
        try:
            resp = self.fetch(url, headers=self._headers(referer), timeout=timeout)
            if resp is not None and resp.status_code == 200:
                text = resp.text
        except Exception:
            pass
        if text:
            if len(cache) > 40:
                cache.clear()
            cache[url] = text
        return text

    def _filters(self):
        sort_filter = [{
            "key": "sort",
            "name": "排序",
            "init": "newest",
            "value": [{"n": n, "v": v} for n, v in self.SORTS],
        }]
        return {tid: sort_filter for tid, _name, paths in self.CATEGORIES if paths}

    def _parse_list(self, page_html):
        """Generic tube-grid parser: anchors wrapping a thumbnail image."""
        videos, seen = [], set()
        if not page_html:
            return videos
        for m in re.finditer(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
                             page_html, re.S | re.I):
            href, inner = m.group(1), m.group(2)
            if "<img" not in inner.lower():
                continue
            url = urljoin(self.HOST + "/", html_lib.unescape(href))
            parsed = urlparse(url)
            if parsed.netloc and "pornavhd.com" not in parsed.netloc:
                continue
            path = parsed.path.rstrip("/")
            if not path or path in ("/category", "/tag", "/page"):
                continue
            if re.search(r'/(category|tag|author|page|wp-admin|wp-login|feed)(/|$)', path):
                continue
            if url in seen:
                continue
            img = re.search(r'<img\b[^>]*(?:data-src|data-lazy-src|src)="([^"]+)"',
                            inner, re.I)
            alt = re.search(r'<img\b[^>]*alt="([^"]*)"', inner, re.I)
            title_attr = re.search(r'title="([^"]+)"', m.group(0)[:400], re.I)
            title = ""
            if alt and alt.group(1).strip():
                title = alt.group(1).strip()
            elif title_attr:
                title = title_attr.group(1).strip()
            if not title:
                text = re.sub(r"<[^>]+>", " ", inner)
                title = re.sub(r"\s+", " ", text).strip()
            if not title:
                title = path.rsplit("/", 1)[-1].replace("-", " ")
            duration = re.search(r'\b(\d{1,2}:\d{2}(?::\d{2})?)\b', inner)
            seen.add(url)
            videos.append({
                "vod_id": url,
                "vod_name": html_lib.unescape(title),
                "vod_pic": urljoin(self.HOST + "/", html_lib.unescape(img.group(1))) if img else "",
                "vod_remarks": duration.group(1) if duration else "",
            })
        return videos

    def _listing_url(self, path, pg, sort):
        url = self.HOST + path
        if int(pg) > 1:
            url = url.rstrip("/") + "/page/%s/" % pg
        if sort and sort != "newest":
            url += "?sort=" + quote(sort)
        return url

    # ---------- media extraction ----------
    def _media_candidates(self, page, page_url):
        """(url, base_score, source) triples, most trustworthy first."""
        found = []

        def add(raw, score, source="裸地址"):
            if not raw:
                return
            url = html_lib.unescape(raw.strip().strip("\\").replace("\\/", "/"))
            url = urljoin(page_url, url)
            if re.search(r'\.(m3u8|mp4)(\?|$)', url, re.I):
                found.append((url, score, source))

        # og:video / twitter player stream
        for m in re.finditer(
                r'<meta[^>]+(?:property|name)="(?:og:video(?::url|:secure_url)?|twitter:player:stream)"[^>]+content="([^"]+)"',
                page, re.I):
            add(m.group(1), 60, "og:video")
        # JSON-LD contentUrl
        for m in re.finditer(r'"contentUrl"\s*:\s*"([^"]+)"', page):
            add(m.group(1), 55, "JSON-LD")
        # <video>/<source> tags: feature players have controls/poster and a
        # player-ish id/class; ad widgets autoplay muted on loop, no controls
        for m in re.finditer(r'<(video|source)\b([^>]*)>', page, re.I):
            tag, attrs = m.group(1).lower(), m.group(2)
            src = re.search(r'\bsrc="([^"]+)"', attrs, re.I)
            if not src:
                continue
            context = page[max(0, m.start() - 400):m.start()].lower()
            low_attrs = attrs.lower()
            if any(k in context for k in
                   ("advert", "banner", "promo", "sponsor", "livecam", "widget")):
                score = 5
            elif tag == "video" and "autoplay" in low_attrs and "controls" not in low_attrs:
                score = 5  # muted looping widget, not the feature player
            elif "controls" in low_attrs or "poster" in low_attrs or \
                    any(k in low_attrs for k in ("player", "main-video", "video-js", "plyr")):
                score = 65
            else:
                score = 45
            add(src.group(1), score, "video标签")
        # data-* attributes carrying the stream (lazy players)
        for m in re.finditer(
                r'data-(?:src|video|file|stream|hls|mp4|url)="([^"]+\.(?:m3u8|mp4)(?:\?[^"]*)?)"',
                page, re.I):
            add(m.group(1), 45, "data属性")
        # encoded addresses in scripts: base64 / urlencoded
        for m in re.finditer(r'["\']([A-Za-z0-9+/=_\-]{40,})["\']', page):
            token = m.group(1)
            try:
                padded = token + "=" * (-len(token) % 4)
                decoded = base64.b64decode(padded).decode("utf-8", "ignore")
            except Exception:
                continue
            for u in re.finditer(r'https?://[^\s"\'<>]+\.(?:m3u8|mp4)(?:\?[^\s"\'<>]*)?',
                                 decoded, re.I):
                add(u.group(0), 45, "base64")
        for m in re.finditer(r'https?%3A%2F%2F[^\s"\'<>]+', page, re.I):
            decoded = unquote(m.group(0))
            if re.search(r'\.(m3u8|mp4)(\?|$)', decoded, re.I):
                add(decoded, 40, "URL编码")
        # player config keys in scripts
        for m in re.finditer(
                r'["\']?(?:file|source|src|video_url|videoUrl|stream|hls|mp4)["\']?\s*[:=]\s*["\']([^"\']+\.(?:m3u8|mp4)(?:\?[^"\']*)?)["\']',
                page, re.I):
            # skip src="..." attributes inside a tag (already scored as
            # video tags above; counting them again as player config
            # would resurrect autoplay ad widgets)
            if page.rfind("<", 0, m.start()) > page.rfind(">", 0, m.start()):
                continue
            add(m.group(1), 40, "播放器配置")
        # any other media URL in the page
        for m in re.finditer(r'https?://[^"\'\s<>\\]+\.(?:m3u8|mp4)(?:\?[^"\'\s<>\\]*)?',
                             page, re.I):
            add(m.group(0), 0, "裸地址")
        return found

    def _score_media(self, url, base, page_url):
        low = url.lower()
        score = base
        for marker in self.AD_MARKERS:
            if marker in low:
                score -= 100
        if re.search(r'(^|[/._-])ad([/._-]|$)', low):
            score -= 100
        if ".m3u8" in low:
            score += 15
        host = urlparse(url).netloc.lower()
        if "pornavhd" in host:
            score += 20
        elif any(k in host for k in ("cdn", "stream", "video", "media", "storage")):
            score += 8
        # feature files usually carry the post slug / id in the path
        slug = urlparse(page_url).path.rstrip("/").rsplit("/", 1)[-1].lower()
        tokens = [t for t in re.split(r'[-_]', slug) if len(t) >= 4]
        if tokens and any(t in low for t in tokens):
            score += 15
        return score

    def _player_iframes(self, page, page_url):
        """Embedded feature-player iframes, best first. Ad widgets and
        pseudo-iframes (window.location scripts) are excluded."""
        scored = []
        for m in re.finditer(r'<iframe\b[^>]*(?:src|data-src)="([^"]+)"', page, re.I):
            raw = html_lib.unescape(m.group(1)).strip()
            if not raw or raw.startswith(("javascript:", "about:", "data:")):
                continue
            url = urljoin(page_url, raw)
            parsed = urlparse(url)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                continue
            low = url.lower()
            if any(marker in low for marker in self.AD_MARKERS):
                continue
            host = parsed.netloc.lower()
            score = 0
            if "playerrecord" in host:
                score += 100
            if re.search(r'/e/[A-Za-z0-9_-]+', parsed.path):
                score += 60
            if any(k in low for k in ("embed", "player", "stream", "video")):
                score += 30
            if re.search(r'/(v|watch)/[A-Za-z0-9_-]+', parsed.path):
                score += 20
            if score:
                scored.append((score, url))
        scored.sort(key=lambda item: -item[0])
        seen, urls = set(), []
        for _score, url in scored:
            if url not in seen:
                seen.add(url)
                urls.append(url)
        return urls[:3]

    @staticmethod
    def _eval_js_concat(expr):
        """Evaluate a JS string-concatenation of literals, e.g.
        "/get_video?id=x&token=" + 'abc'.substring(1). Returns "" if
        the expression contains anything we cannot evaluate safely."""
        parts = []
        pos = 0
        token_re = re.compile(
            r"""\s*(?:"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)')"""
            r"""(?:\s*\.\s*(?:substring|slice)\s*\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?"""
            r"""\s*(\+|$)""")
        while pos < len(expr):
            m = token_re.match(expr, pos)
            if not m:
                return ""
            text = m.group(1) if m.group(1) is not None else m.group(2)
            text = text.replace("\\/", "/").replace('\\"', '"').replace("\\'", "'")
            if m.group(3) is not None:
                start = int(m.group(3))
                end = int(m.group(4)) if m.group(4) is not None else None
                text = text[start:end]
            parts.append(text)
            pos = m.end()
            if m.group(5) == "$" or pos >= len(expr):
                break
        return "".join(parts)

    def _player_page_candidates(self, page, player_url):
        """Media candidates inside the embedded player page, including
        Streamtape-family get_video links (plain, in botlink/robotlink
        elements, or built by JS string concatenation)."""
        found = list(self._media_candidates(page, player_url))

        def add(raw, score, source):
            if not raw:
                return
            url = html_lib.unescape(raw.strip().replace("\\/", "/"))
            if url.startswith("//"):
                url = "https:" + url
            url = urljoin(player_url, url)
            if "get_video" in url or re.search(r'\.(m3u8|mp4)(\?|$)', url, re.I):
                found.append((url, score, source))

        # botlink / robotlink element text (Streamtape family)
        for m in re.finditer(
                r'id="(?:botlink|robotlink|videolink)"[^>]*>([^<]+)<', page, re.I):
            add(m.group(1), 90, "botlink")
        # JS assignments / concatenations mentioning get_video or media
        literal = r"""(?:"[^"]*"|'[^']*')(?:\s*\.\s*(?:substring|slice)\s*\([^)]*\))?"""
        for m in re.finditer(
                r'(?:innerHTML|src|href|url|file|source)\s*[:=]\s*('
                + literal + r'(?:\s*\+\s*' + literal + r')+)', page):
            value = self._eval_js_concat(m.group(1))
            if "get_video" in value or re.search(r'\.(m3u8|mp4)', value, re.I):
                add(value, 90, "JS拼接")
        # plain get_video links anywhere in the player page
        for m in re.finditer(r"(?:https?:)?//[^\"'\s<>]+/get_video\?[^\"'\s<>]+"
                             r"|/get_video\?[^\"'\s<>]+", page):
            add(m.group(0), 85, "get_video")
        return found

    # ---------- StreamOrigin player protocol ----------
    @staticmethod
    def _so_play(page):
        """Parse the StreamOrigin so-play JSON block -> (data, error)."""
        m = re.search(r'<script id="so-play"[^>]*>(.*?)</script>',
                      page or "", re.S)
        if not m:
            return {}, ""
        try:
            obj = json.loads(html_lib.unescape(m.group(1)))
        except Exception:
            return {}, ""
        if isinstance(obj, dict):
            return obj.get("data") or {}, obj.get("error") or ""
        return {}, ""

    @staticmethod
    def _so_k(token, f):
        """Evaluate the player's f checksum. It is a small JS hash
        program regenerated per page (random variable names, constants
        and op order), so this is a tiny safe evaluator for that
        grammar: assignments to the hash var, Math.imul, + - * ^ & |
        << >> >>>, ternary, parentheses. Returns "" on any surprise."""
        mask = 0xFFFFFFFF
        try:
            decl = re.match(
                r'var\s+(\w+)=(\d+),(\w+)=0,(\w+),(\w+)=t\.length;'
                r'for\(;\3<\5;\3\+\+\)\{\4=t\.charCodeAt\(\3\);(.*)\}'
                r'(.*)return\s+\1\.toString\(36\)\s*$', f or "", re.S)
            if not decl:
                return ""
            hash_var, init, idx_var, char_var, len_var = (
                decl.group(1), int(decl.group(2)), decl.group(3),
                decl.group(4), decl.group(5))
            loop_ops = [x for x in decl.group(6).split(";") if x.strip()]
            final_ops = [x for x in decl.group(7).split(";") if x.strip()]

            def tokenize(expr):
                toks, pos = [], 0
                pat = re.compile(
                    r'\s*(?:(\d+)|(Math\.imul)|([A-Za-z_]\w*)|'
                    r'(>>>|<<|>>|===|!==|==|!=|<=|>=|&&|\|\||[-+*%^&|<>?:(),!~]))')
                while pos < len(expr):
                    if expr[pos:].strip() == "":
                        break
                    m = pat.match(expr, pos)
                    if not m:
                        raise ValueError(expr[pos:])
                    pos = m.end()
                    if m.group(1) is not None:
                        toks.append(("num", int(m.group(1))))
                    elif m.group(2):
                        toks.append(("imul", None))
                    elif m.group(3):
                        toks.append(("var", m.group(3)))
                    else:
                        toks.append(("op", m.group(4)))
                toks.append(("end", None))
                return toks

            def evaluate(expr, env):
                toks = tokenize(expr)
                state = {"i": 0}

                def peek():
                    return toks[state["i"]]

                def take(kind=None, val=None):
                    tok = toks[state["i"]]
                    if kind and tok[0] != kind:
                        raise ValueError(tok)
                    if val and tok[1] != val:
                        raise ValueError(tok)
                    state["i"] += 1
                    return tok

                def accept(val):
                    if peek() == ("op", val):
                        state["i"] += 1
                        return True
                    return False

                def int32(x):
                    x &= mask
                    return x - 0x100000000 if x >= 0x80000000 else x

                def parse_ternary():
                    cond = parse_or()
                    if accept("?"):
                        yes = parse_ternary()
                        take("op", ":")
                        no = parse_ternary()
                        return yes if cond else no
                    return cond

                def parse_or():
                    val = parse_and()
                    while accept("||"):
                        rhs = parse_and()
                        val = 1 if (val or rhs) else 0
                    return val

                def parse_and():
                    val = parse_bitor()
                    while accept("&&"):
                        rhs = parse_bitor()
                        val = 1 if (val and rhs) else 0
                    return val

                def parse_bitor():
                    val = parse_bitxor()
                    while accept("|"):
                        val = (val | parse_bitxor()) & mask
                    return val

                def parse_bitxor():
                    val = parse_bitand()
                    while accept("^"):
                        val = (val ^ parse_bitand()) & mask
                    return val

                def parse_bitand():
                    val = parse_equality()
                    while peek() == ("op", "&"):
                        take()
                        val = (val & parse_equality()) & mask
                    return val

                def parse_equality():
                    val = parse_relational()
                    while peek()[0] == "op" and peek()[1] in \
                            ("==", "!=", "===", "!=="):
                        op = take()[1]
                        rhs = parse_relational()
                        val = 1 if (val == rhs) == \
                            (op in ("==", "===")) else 0
                    return val

                def parse_relational():
                    val = parse_shift()
                    while peek()[0] == "op" and peek()[1] in \
                            ("<", ">", "<=", ">="):
                        op = take()[1]
                        rhs = parse_shift()
                        val = 1 if {"<": val < rhs, ">": val > rhs,
                                    "<=": val <= rhs,
                                    ">=": val >= rhs}[op] else 0
                    return val

                def parse_shift():
                    val = parse_add()
                    while peek()[0] == "op" and peek()[1] in \
                            ("<<", ">>", ">>>"):
                        op = take()[1]
                        rhs = parse_add() & 31
                        if op == "<<":
                            val = (val << rhs) & mask
                        elif op == ">>":
                            val = (int32(val) >> rhs) & mask
                        else:
                            val = (val & mask) >> rhs
                    return val

                def parse_add():
                    val = parse_mul()
                    while peek()[0] == "op" and peek()[1] in ("+", "-"):
                        op = take()[1]
                        rhs = parse_mul()
                        val = val + rhs if op == "+" else val - rhs
                    return val

                def parse_mul():
                    val = parse_unary()
                    while peek()[0] == "op" and peek()[1] in ("*", "%"):
                        op = take()[1]
                        rhs = parse_unary()
                        val = val * rhs if op == "*" else val % rhs
                    return val

                def parse_unary():
                    if accept("-"):
                        return -parse_unary()
                    if accept("+"):
                        return parse_unary()
                    if accept("~"):
                        return (~parse_unary()) & mask
                    if accept("!"):
                        return 0 if parse_unary() else 1
                    return parse_primary()

                def parse_primary():
                    tok = take()
                    if tok[0] == "num":
                        return tok[1]
                    if tok[0] == "var":
                        if tok[1] not in env:
                            raise ValueError(tok)
                        return env[tok[1]]
                    if tok[0] == "imul":
                        take("op", "(")
                        a = parse_ternary()
                        take("op", ",")
                        b = parse_ternary()
                        take("op", ")")
                        return (a * b) & mask
                    if tok == ("op", "("):
                        val = parse_ternary()
                        take("op", ")")
                        return val
                    raise ValueError(tok)

                result = parse_ternary()
                if peek()[0] != "end":
                    raise ValueError(peek())
                return result

            def run_ops(ops, env):
                for op in ops:
                    m = re.match(r'\s*(\w+)\s*=(.*)$', op, re.S)
                    if not m or m.group(1) != hash_var:
                        raise ValueError(op)
                    env[hash_var] = evaluate(m.group(2), env) & mask

            env = {hash_var: init & mask, idx_var: 0, char_var: 0,
                   len_var: len(token)}
            for i, ch in enumerate(token):
                env[idx_var] = i
                env[char_var] = ord(ch)
                run_ops(loop_ops, env)
            run_ops(final_ops, env)
            value = env[hash_var] & mask
        except Exception:
            return ""
        digits = "0123456789abcdefghijklmnopqrstuvwxyz"
        out = "0" if value == 0 else ""
        while value:
            value, r = divmod(value, 36)
            out = digits[r] + out
        return out

    def _so_media(self, data):
        media = (data or {}).get("hls") or (data or {}).get("mp4") or ""
        if media.startswith("/"):
            media = "https://embedorigin.cc" + media
        return media

    def _streamorigin_media(self, player_url, player_page, detail_url):
        media = self._streamorigin_exchange(player_url, player_page,
                                            detail_url)
        if media:
            return media
        data, _err = self._so_play(player_page)
        if not data:
            return ""  # not a StreamOrigin page; generic extraction next
        # tokens may have expired in cache: one fresh page, one retry
        try:
            resp = self.fetch(player_url, headers=self._headers(detail_url),
                              timeout=12)
            fresh = resp.text if resp is not None and \
                resp.status_code == 200 else ""
        except Exception:
            fresh = ""
        if fresh and fresh != player_page:
            return self._streamorigin_exchange(player_url, fresh, detail_url)
        return ""

    def _streamorigin_exchange(self, player_url, player_page, detail_url):
        """Exchange the embed page's ad/view tokens for the signed
        stream, exactly as the player JS does on play:
        1) POST the view token to the beat endpoint (registers view)
        2) GET the embed page with ref + ad + k checksum
        The answer's so-play JSON then carries hls/mp4."""
        code_m = re.search(r'/e/([A-Za-z0-9_-]+)', urlparse(player_url).path)
        if not code_m:
            return ""
        code = code_m.group(1)
        data, _err = self._so_play(player_page)
        media = self._so_media(data)
        if media:
            return media
        ad, view, f = data.get("ad"), data.get("view"), data.get("f")
        if not ad or not f:
            return ""
        k = self._so_k(ad, f)
        if not k:
            return ""
        parsed = urlparse(player_url)
        origin = "%s://%s" % (parsed.scheme, parsed.netloc)
        session = ("".join(random.choice("abcdefghijklmnopqrstuvwxyz0123456789")
                           for _ in range(12))
                   + format(int(time.time() * 1000), "x"))
        for _attempt in range(2):
            if view:
                try:
                    self.post(
                        "https://embedorigin.cc/app/v1/play/%s/beat" % code,
                        json={"session": session, "watched_sec": 0,
                              "adblock": False, "ref": detail_url,
                              "pos": 0, "len": 0, "view": view},
                        headers={"User-Agent": self.UA, "Origin": origin,
                                 "Referer": player_url},
                        timeout=12)
                except Exception:
                    pass
            query = urlencode({"ref": detail_url, "ad": ad, "k": k})
            try:
                resp = self.fetch(player_url + "?" + query,
                                  headers={"User-Agent": self.UA},
                                  timeout=12)
                answer = resp.text if resp is not None and \
                    resp.status_code == 200 else ""
            except Exception:
                answer = ""
            data2, error = self._so_play(answer)
            media = self._so_media(data2)
            if media:
                return media
            if "expired" not in (error or ""):
                break
            # expired link: re-register the view and retry once
        return ""


    # ---------- playlist-repair proxy ----------
    def _proxy_text(self, url):
        cache = getattr(self, "_playlist_cache", None)
        if cache is None:
            cache = self._playlist_cache = {}
        if url in cache:
            return cache[url]
        text = ""
        try:
            resp = self.fetch(url, headers={"User-Agent": self.UA},
                              timeout=20)
            if resp is not None and resp.status_code == 200:
                text = resp.text
        except Exception:
            pass
        if text:
            if len(cache) > 20:
                cache.clear()
            cache[url] = text
        return text

    def _segment_head(self, playlist_text, playlist_url):
        """First bytes of the first segment (honouring its byte range)."""
        byte_range = None
        for line in playlist_text.splitlines():
            line = line.strip()
            if line.startswith("#EXT-X-BYTERANGE:"):
                m = re.match(r'#EXT-X-BYTERANGE:(\d+)(?:@(\d+))?', line)
                if m:
                    byte_range = (int(m.group(2) or 0), int(m.group(1)))
            elif line and not line.startswith("#"):
                url = urljoin(playlist_url, line)
                off, length = byte_range or (0, 262144)
                end = off + min(length, 262144) - 1
                try:
                    resp = self.fetch(
                        url, headers={"User-Agent": self.UA,
                                      "Range": "bytes=%d-%d" % (off, end)},
                        timeout=20)
                    if resp is not None and resp.status_code in (200, 206):
                        data = resp.content
                        if resp.status_code == 200 and off:
                            data = data[off:off + 262144]
                        return data
                except Exception:
                    pass
                return b""
        return b""

    def _probe_codecs(self, master_text, master_url):
        """CODECS value probed from the first video/audio segments:
        avc1.PPCCLL from the SPS, mp4a.40.N from the ADTS header."""
        codecs = []
        variant = ""
        audio = ""
        for line in master_text.splitlines():
            line = line.strip()
            if line.startswith("#EXT-X-MEDIA:") and 'TYPE=AUDIO' in line:
                m = re.search(r'URI="([^"]+)"', line)
                if m:
                    audio = urljoin(master_url, m.group(1))
            elif line and not line.startswith("#"):
                variant = urljoin(master_url, line)
        if variant:
            head = self._segment_head(self._proxy_text(variant), variant)
            m = re.search(rb'\x00\x00\x00\x01\x67(.)(.)(.)', head, re.S) or \
                re.search(rb'\x00\x00\x01\x67(.)(.)(.)', head, re.S)
            if m:
                codecs.append("avc1.%02x%02x%02x" % (
                    m.group(1)[0], m.group(2)[0], m.group(3)[0]))
            elif re.search(rb'\x00\x00\x00\x01\x42', head):
                codecs.append("hvc1.1.6.L120.B0")
        if audio:
            head = self._segment_head(self._proxy_text(audio), audio)
            m = re.search(rb'\xff[\xf1\xf9](.)', head, re.S)
            if m:
                profile = ((m.group(1)[0] >> 6) & 3) + 1
                codecs.append("mp4a.40.%d" % profile)
        return ",".join(codecs)

    def proxy(self, params):
        kind = (params or {}).get("kind", "")
        url = (params or {}).get("url", "")
        if kind == "master" and url:
            text = self._proxy_text(url)
            if not text:
                return [502, "text/plain", ""]
            codecs = ""
            if "CODECS=" not in text:
                try:
                    codecs = self._probe_codecs(text, url)
                except Exception:
                    codecs = ""
            out = []
            for line in text.splitlines():
                stripped = line.strip()
                if stripped.startswith("#EXT-X-MEDIA:"):
                    line = re.sub(
                        r'URI="([^"]+)"',
                        lambda m: 'URI="proxy://?kind=playlist&url=%s"'
                        % quote(urljoin(url, m.group(1)), safe=""),
                        line)
                elif stripped.startswith("#EXT-X-STREAM-INF:"):
                    if codecs and "CODECS=" not in line:
                        line = line.rstrip() + ',CODECS="%s"' % codecs
                elif stripped and not stripped.startswith("#"):
                    line = "proxy://?kind=playlist&url=" + quote(
                        urljoin(url, stripped), safe="")
                out.append(line)
            return [200, "application/vnd.apple.mpegurl",
                    "\n".join(out) + "\n"]
        if kind == "playlist" and url:
            text = self._proxy_text(url)
            if not text:
                return [502, "text/plain", ""]
            durations = [float(x) for x in
                         re.findall(r'#EXTINF:([\d.]+)', text)]
            target = int(max(durations) + 0.999) if durations else 6
            out, byte_range = [], None
            for line in text.splitlines():
                stripped = line.strip()
                if stripped.startswith("#EXT-X-BYTERANGE:"):
                    m = re.match(r'#EXT-X-BYTERANGE:(\d+)(?:@(\d+))?',
                                 stripped)
                    if m:
                        byte_range = (int(m.group(2) or 0),
                                      int(m.group(1)))
                    continue  # segments are forwarded whole instead
                if stripped.startswith("#EXT-X-TARGETDURATION:"):
                    line = "#EXT-X-TARGETDURATION:%d" % target
                elif stripped.startswith("#EXT-X-MAP:") or \
                        stripped.startswith("#EXT-X-KEY:"):
                    line = re.sub(
                        r'URI="([^"]+)"',
                        lambda m: 'URI="proxy://?kind=segment&url=%s"'
                        % quote(urljoin(url, m.group(1)), safe=""),
                        line)
                elif stripped and not stripped.startswith("#"):
                    seg = "proxy://?kind=segment&url=" + quote(
                        urljoin(url, stripped), safe="")
                    if byte_range:
                        seg += "&off=%d&len=%d" % byte_range
                    line = seg
                    byte_range = None
                out.append(line)
            return [200, "application/vnd.apple.mpegurl",
                    "\n".join(out) + "\n"]
        if kind == "segment" and url:
            off = int(params.get("off") or 0)
            length = int(params.get("len") or 0)
            headers = {"User-Agent": self.UA}
            if length:
                headers["Range"] = "bytes=%d-%d" % (off, off + length - 1)
            try:
                resp = self.fetch(url, headers=headers, timeout=30,
                                  stream=True)
            except Exception:
                return [502, "text/plain", ""]
            if resp is None or resp.status_code not in (200, 206):
                return [502, "text/plain", ""]
            if length and resp.status_code == 200:
                # upstream ignored the range: cut the segment out here
                data = resp.content[off:off + length]
                return [200, "video/mp2t", data,
                        {"Content-Length": str(len(data))}]
            extra = {"Content-Length": str(length)} if length else {}
            return [200, "video/mp2t", resp, extra]
        return [404, "text/plain", ""]

    def _extract_feature(self, page, page_url):
        """Return (media_url, player_url). Follows the embedded player
        iframe first (where the feature actually lives); falls back to
        scored extraction on the detail page itself."""
        player_url = ""
        for iframe in self._player_iframes(page, page_url):
            player_url = player_url or iframe
            player_page = self._get(iframe, referer=page_url)
            if not player_page:
                continue
            # StreamOrigin protocol first: its initial page has no
            # stream address at all until the token exchange above.
            media = self._streamorigin_media(iframe, player_page, page_url)
            if media:
                return media, iframe
            best, best_score = "", -10 ** 9
            for url, base, _src in self._player_page_candidates(player_page, iframe):
                score = self._score_media(url, base + 25, page_url)
                if "get_video" in url:
                    score += 30
                if score > best_score:
                    best, best_score = url, score
            if best and best_score >= 40:
                return best, iframe
        # no usable player iframe: scored extraction on the detail page
        best, best_score = "", -10 ** 9
        for url, base, _src in self._media_candidates(page, page_url):
            score = self._score_media(url, base, page_url)
            if score > best_score:
                best, best_score = url, score
        if best and best_score >= 40:
            return best, player_url
        return "", player_url

    def _best_media(self, page, page_url):
        return self._extract_feature(page, page_url)[0]

    # ---------- detail tags / related ----------
    def _parse_tags(self, page):
        """Return (categories, publishers): lists of (name, listing_path)."""
        cats, pubs, seen = [], [], set()
        for m in re.finditer(
                r'<a\b[^>]*href="([^"]*/(?:category|tag|model|models|actor|actors|author|channel|studio)/([^"/]+)/?)"[^>]*>(.*?)</a>',
                page, re.S | re.I):
            href, slug, inner = m.group(1), m.group(2), m.group(3)
            if "<img" in inner.lower():
                continue
            name = re.sub(r"<[^>]+>", " ", inner)
            name = re.sub(r"\s+", " ", html_lib.unescape(name)).strip()
            name = name.lstrip("#★☆ ").strip()
            if not name or len(name) > 40:
                name = slug.replace("-", " ")
            path = urlparse(urljoin(self.HOST + "/", html_lib.unescape(href))).path
            if not path.endswith("/"):
                path += "/"
            if path in seen:
                continue
            seen.add(path)
            if "/category/" in path:
                cats.append((name, path))
            else:
                pubs.append((name, path))
        return cats[:6], pubs[:6]

    # ---------- TVBox contract ----------
    def homeContent(self, filter):
        classes = [{"type_id": tid, "type_name": name}
                   for tid, name, _paths in self.CATEGORIES]
        result = {"class": classes}
        if filter:
            result["filters"] = self._filters()
        return result

    def homeVideoContent(self):
        videos = self._parse_list(self._get(self.HOST + "/"))
        return {"list": videos}

    def categoryContent(self, tid, pg, filter, extend):
        pg = int(pg or 1)
        if tid in self.EXTERNAL:
            name, url = self.EXTERNAL[tid]
            item = {"vod_id": url, "vod_name": name, "vod_pic": "",
                    "vod_remarks": "外部链接"}
            return {"list": [item] if pg == 1 else [],
                    "page": pg, "pagecount": 1, "limit": 1, "total": 1}
        sort = (extend or {}).get("sort", "newest")
        if tid.startswith("/"):
            # dynamic category: a tag / publisher listing from a detail page
            paths = [tid]
        else:
            paths = dict((t, p) for t, _n, p in self.CATEGORIES).get(tid, ["/"])
            cached = getattr(self, "_path_cache", {}).get(tid)
            if cached:
                paths = [cached]
        videos = []
        for path in paths:
            videos = self._parse_list(self._get(self._listing_url(path, pg, sort)))
            if videos:
                if not tid.startswith("/"):
                    self._path_cache[tid] = path
                break
        return {"list": videos, "page": pg,
                "pagecount": pg + 1 if videos else pg,
                "limit": len(videos) or 20, "total": 9999}

    def detailContent(self, ids):
        url = ids[0]
        name = url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ") or url
        pic = ""
        cats, pubs, related = [], [], []
        if "pornavhd.com" in url:
            page = self._get(url)
            og_title = re.search(r'property="og:title"\s+content="([^"]+)"', page)
            og_image = re.search(r'property="og:image"\s+content="([^"]+)"', page)
            if og_title:
                name = html_lib.unescape(og_title.group(1))
            if og_image:
                pic = html_lib.unescape(og_image.group(1))
            cats, pubs = self._parse_tags(page)
            related = [v for v in self._parse_list(page)
                       if v["vod_id"].rstrip("/") != url.rstrip("/")][:30]

        def clean(text):
            return re.sub(r'[$#]', " ", text).strip()

        # episode list under the player: feature first, then related titles
        episodes = ["播放正片$" + url]
        for v in related:
            label = clean(v["vod_name"])[:60] or "相关视频"
            if v["vod_remarks"]:
                label = v["vod_remarks"] + " · " + label
            episodes.append(label + "$" + v["vod_id"])

        tag_names = [n for n, _p in cats + pubs]
        content = ("系列/发布者：" + "、".join(tag_names)) if tag_names else ""
        vod = {
            "vod_id": url,
            "vod_name": name,
            "vod_pic": pic,
            "vod_content": content,
            # feature line + fresh-retry line (sniffing this player
            # only times out: the stream is released by token exchange)
            "vod_play_from": "正片$$$备用线路",
            "vod_play_url": "#".join(episodes) + "$$$" + "#".join(episodes),
        }
        if cats:
            vod["type_name"] = cats[0][0]
        if tag_names:
            vod["vod_class"] = ",".join(tag_names)
            # capsules open the source category listing for that tag
            vod["vod_tag_ids"] = ",".join(
                "%s:%s" % (n.replace(",", " ").replace(":", " "), p)
                for n, p in cats + pubs)
        if pubs:
            # credit links open the publisher's listing in the source
            vod["vod_actor"] = ",".join(
                '[a=cr:%s/]%s[/a]' % (
                    json.dumps({"id": p, "name": n}, ensure_ascii=False), n)
                for n, p in pubs)
        return {"list": [vod]}

    def searchContent(self, key, quick, pg="1"):
        pg = int(pg or 1)
        url = self.HOST + "/?s=" + quote(key)
        if pg > 1:
            url += "&paged=%s" % pg
        videos = self._parse_list(self._get(url))
        return {"list": videos, "page": pg,
                "pagecount": pg + 1 if videos else pg,
                "limit": len(videos) or 20, "total": 9999}

    def playerContent(self, flag, id, vipFlags):
        url = id
        if re.search(r'\.(m3u8|mp4)(\?|$)', url or "", re.I) or "get_video" in (url or ""):
            return {"parse": 0, "url": url, "header": self._headers()}
        if "pornavhd.com" not in url:
            # external live-cam links etc.: let the app sniff
            return {"parse": 1, "url": url, "header": self._headers()}
        if "备用" in (flag or "") or "嗅探" in (flag or ""):
            # backup line: drop cached pages and re-run the whole
            # extraction with fresh tokens
            cache = getattr(self, "_page_cache", None)
            if cache is not None:
                cache.clear()
        page = self._get(url)  # cached from detailContent when available
        if not page:
            return {"parse": 1, "url": url, "header": self._headers()}
        media, player_url = self._extract_feature(page, url)
        if media:
            backup = "备用" in (flag or "") or "嗅探" in (flag or "")
            if not backup and ".m3u8" in media:
                # feature line: repaired playlist through the spider
                # proxy (see proxy()); backup line keeps the direct
                # signed master with fresh tokens
                try:
                    proxied = self.proxyUrl({"kind": "master",
                                             "url": media})
                    if proxied:
                        return {"parse": 0, "url": proxied, "header": {}}
                except Exception:
                    pass
            return {"parse": 0, "url": media,
                    "header": self._headers(referer=player_url or url)}
        if player_url:
            return {"parse": 1, "url": player_url,
                    "header": self._headers(referer=url)}
        return {"parse": 1, "url": url, "header": self._headers()}

    def isVideoFormat(self, url):
        return bool(re.search(r'\.(m3u8|mp4)(\?|$)', url or "", re.I))

    def manualVideoCheck(self):
        return False
