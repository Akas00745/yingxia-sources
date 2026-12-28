/** @type {import('./_venera_.js')} */
// 秀色女神 (m.xsnvshen.com) 映匣漫画源：图集 = 漫画，图片 = 页面。免登录。

class XsNvShen extends ComicSource {
    name = "秀色女神"
    key = "xsnvshen"
    version = "1.2.0"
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
                name: "机构",
                type: "fixed",
                categories: ["高清套图推荐", "秀人网", "爱蜜社", "头条女神", "美媛馆", "DGC套图", "嗲囡囡", "波萝社", "魅妍社", "爱尤物", "尤果网", "推女神"],
                itemType: "category",
                categoryParams: ["/album/hd/", "/album/hd/147/", "/album/hd/1/", "/album/hd/89/", "/album/hd/102/", "/album/hd/111/", "/album/hd/113/", "/album/hd/119/", "/album/hd/122/", "/album/hd/127/", "/album/hd/162/", "/album/hd/192/"],
            },
            {
                name: "标签",
                type: "fixed",
                categories: ["女神图集", "性感美女", "诱惑美女", "爱尤物美女", "尤果网美女", "内衣美女", "私房照", "黑丝美女", "岛国美女"],
                itemType: "category",
                categoryParams: ["/album/", "/album/t2/", "/album/t96/", "/album/t127/", "/album/t162/", "/album/t175/", "/album/t176/", "/album/t183/", "/album/t108/"],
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
            const cover = (html.match(/(?:thumb_\d+x\d+\/)?album\/\d+\/\d+\/(?:000|cover)\.jpg/) || [])[0];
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
            let girlId = null, titleCount = 0;
            for (let p = 1; p <= 30; p++) {
                const html = await this.fetchHtml(p > 1 ? `/album/${comicId}?p=${p}` : `/album/${comicId}`);
                if (p === 1) {
                    const cm = html.match(/album\/(\d+)\/(\d+)\//);
                    if (cm) girlId = cm[1];
                    const tm = html.match(/\[(\d+)P\]/);
                    if (tm) titleCount = parseInt(tm[1]);
                }
                let added = 0;
                const re = /(?:datafull|src)="(?:https?:)?(\/\/img\.xsnvshen\.com\/(?:thumb_\d+x\d+\/)?album\/\d+\/\d+\/\d+\.jpg)"/g;
                let m;
                while ((m = re.exec(html)) !== null) {
                    const u = "https:" + m[1].replace(/thumb_\d+x\d+\//, "");
                    if (!seen.has(u)) { seen.add(u); images.push(u); added++; }
                }
                if (added === 0 || !/pg_next/.test(html)) break;
            }
            if (images.length === 0 && girlId && titleCount > 0) {
                for (let i = 0; i < titleCount; i++) {
                    images.push(`https://img.xsnvshen.com/album/${girlId}/${comicId}/${String(i).padStart(3, "0")}.jpg`);
                }
            }
            if (images.length === 0) throw "没有解析到图片，可能站点改版或被拦截";
            images.sort();
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({ headers: { "Referer": `${this.base}/album/${comicId}`, "User-Agent": this.headers["User-Agent"] } }),
        onThumbnailLoad: (url) => ({ headers: { "Referer": this.base + "/album/", "User-Agent": this.headers["User-Agent"] } }),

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
