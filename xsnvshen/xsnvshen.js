/** @type {import('./_venera_.js')} */
// 秀色女神 (m.xsnvshen.com) 映匣漫画源：图集 = 漫画，图片 = 页面。免登录。

class XsNvShen extends ComicSource {
    name = "秀色女神"
    key = "xsnvshen"
    version = "1.0.0"
    minAppVersion = "1.4.0"
    url = "https://raw.githubusercontent.com/Akas00745/yingxia-sources/main/xsnvshen/xsnvshen.js"
    base = "https://m.xsnvshen.com"

    get headers() {
        return {
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            "Referer": this.base + "/",
        };
    }

    async fetchHtml(path) {
        const res = await Network.get(this.base + path, this.headers);
        if (res.status !== 200) throw `请求失败: HTTP ${res.status}`;
        return res.body;
    }

    parseList(html) {
        const comics = [];
        const seen = new Set();
        const re = /<a href="\/album\/(\d+)">\s*<div[^>]*>\s*<img[^>]+src="([^"]+)"[^>]*alt="([^"]*)"/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            if (seen.has(m[1])) continue;
            seen.add(m[1]);
            comics.push(new Comic({
                id: m[1],
                title: m[3],
                cover: m[2].startsWith("//") ? "https:" + m[2] : m[2],
            }));
        }
        return comics;
    }

    async loadPath(path, page) {
        const sep = path.includes("?") ? "&" : "?";
        const html = await this.fetchHtml(page > 1 ? `${path}${sep}p=${page}` : path);
        const comics = this.parseList(html);
        const hasNext = /pg_next/.test(html) || new RegExp(`[?&]p=${page + 1}"`).test(html);
        return { comics, maxPage: hasNext ? page + 1 : page };
    }

    explore = [
        {
            title: "秀人最新",
            type: "multiPageComicList",
            load: async (page) => this.loadPath("/album/hd/147/", page),
        },
        {
            title: "高清套图",
            type: "multiPageComicList",
            load: async (page) => this.loadPath("/album/hd/", page),
        },
    ]

    category = {
        title: "秀色女神",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["秀人网", "高清套图", "全部图集", "性感美女", "诱惑美女", "爱尤物", "尤果网", "内衣美女", "私房照", "黑丝美女", "岛国美女"],
                itemType: "category",
                categoryParams: ["/album/hd/147/", "/album/hd/", "/album/", "/album/t2/", "/album/t96/", "/album/t127/", "/album/t162/", "/album/t175/", "/album/t176/", "/album/t183/", "/album/t108/"],
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => this.loadPath(param, page),
    }

    search = {
        load: async (keyword, options, page) => this.loadPath(`/search?w=${encodeURIComponent(keyword)}`, page),
        enableTagsSuggestions: false,
    }

    comic = {
        loadInfo: async (id) => {
            const html = await this.fetchHtml(`/album/${id}`);
            const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1] || `图集 ${id}`;
            const girl = html.match(/href="\/girl\/(\d+)"[^>]*>([^<]+)</);
            const cover = (html.match(/thumb_600x900\/album\/\d+\/\d+\/000\.jpg/) || [])[0];
            return new ComicDetails({
                title: title.replace(/_秀色女神$/, ""),
                cover: cover ? "https://img.xsnvshen.com/" + cover : "",
                tags: { "模特": girl ? [girl[2].trim()] : [] },
                chapters: { "all": "全部图片" },
            });
        },

        loadEp: async (comicId, epId) => {
            const images = [];
            const seen = new Set();
            for (let p = 1; p <= 30; p++) {
                const html = await this.fetchHtml(p > 1 ? `/album/${comicId}?p=${p}` : `/album/${comicId}`);
                const re = /datafull="(\/\/img\.xsnvshen\.com\/album\/\d+\/\d+\/\d+\.jpg)"/g;
                let m, added = 0;
                while ((m = re.exec(html)) !== null) {
                    const u = "https:" + m[1];
                    if (!seen.has(u)) { seen.add(u); images.push(u); added++; }
                }
                if (added === 0 || !/pg_next/.test(html)) break;
            }
            if (images.length === 0) throw "没有解析到图片，可能站点改版或被拦截";
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({ headers: { "Referer": this.base + "/" } }),
        onThumbnailLoad: (url) => ({ headers: { "Referer": this.base + "/" } }),

        link: {
            domains: ["m.xsnvshen.com", "www.xsnvshen.com"],
            linkToId: (url) => {
                const match = url.match(/\/album\/(\d+)/);
                return match ? match[1] : null;
            },
        },
        enableTagsTranslate: false,
    }
}
