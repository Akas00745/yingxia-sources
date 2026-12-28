/** @type {import('./_venera_.js')} */
// 秀色女神 (m.xsnvshen.com) 映匣漫画源 v2：图集 = 漫画，图片 = 页面。免登录。
// 分类按站点结构分组：高清套图 / 着装 / 风格 / 体征 / 场景 / 地域 / 机构。
// 原图有 Referer 防盗链：配合 QX 脚本 xsnvshen-referer.js 注入图集页 Referer。

class XsNvShen extends ComicSource {
    name = "秀色女神"
    key = "xsnvshen"
    version = "2.9.0"
    minAppVersion = "1.4.0"
    url = "https://raw.githubusercontent.com/Akas00745/yingxia-sources/main/xsnvshen/xsnvshen.js"
    base = "https://m.xsnvshen.com"

    settings = {
        diag: {
            title: "诊断（把结果截图发我）",
            type: "callback",
            buttonText: "运行",
            callback: async () => {
                const paths = ["/album/t183/"];
                let out = "";
                for (const path of paths) {
                    try {
                        const res = await Network.get(this.base + path, this.headers);
                        const body = res.body || "";
                        const title = ((body.match(/<title>([^<]{0,12})/) || [])[1] || "?");
                        out += `${path} 状态${res.status} 长${body.length} 标题:${title} 图集链接${(body.match(/href="\/album\/\d+"/g) || []).length} 解析${this.parseList(body).length} 首图${(body.match(/<img[^>]{0,80}/) || ["?"])[0]}\n`;
                    } catch (e) { out += `${path} 失败:${e}\n`; }
                }
                throw out;
            },
        },
    }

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
        const re = /<a href=['"]\/album\/(\d+)['"]>\s*<div[^>]*>\s*<img[^>]+src=['"]([^'"]+)['"][^>]*alt=['"]([^'"]*)['"]/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            if (seen.has(m[1])) continue;
            seen.add(m[1]);
            comics.push(new Comic({
                id: m[1],
                title: m[3],
                cover: (m[2].startsWith("//") ? "https:" + m[2] : m[2]).replace(/thumb_\d+x\d+/, "thumb_600x900").replace(/cover\.jpg$/, "000.jpg"),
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
        { title: "秀人最新", type: "multiPageComicList", load: async (page) => this.loadPath("/album/hd/147/", page) },
        { title: "高清套图", type: "multiPageComicList", load: async (page) => this.loadPath("/album/hd/", page) },
        { title: "女神图集", type: "multiPageComicList", load: async (page) => this.loadPath("/album/", page) },
    ]

    category = {
        title: "秀色女神",
        parts: [
            {
                name: "高清套图",
                type: "fixed",
                categories: ["高清推荐", "秀人网", "爱蜜社", "头条女神", "美媛馆", "DGC套图", "嗲囡囡", "波萝社", "魅妍社", "爱尤物", "尤果网", "推女神"],
                itemType: "category",
                categoryParams: ["/album/hd/", "/album/hd/147/", "/album/hd/1/", "/album/hd/89/", "/album/hd/102/", "/album/hd/111/", "/album/hd/113/", "/album/hd/119/", "/album/hd/122/", "/album/hd/127/", "/album/hd/162/", "/album/hd/192/"],
            },
            {
                name: "着装",
                type: "fixed",
                categories: ["丁字裤", "比基尼", "黑丝", "内衣", "湿身", "旗袍", "肚兜", "空姐", "护士", "和服", "制服", "校服", "女仆", "瑜伽服", "婚纱", "拳击宝贝", "角色扮演", "足球宝贝", "篮球宝贝"],
                itemType: "category",
                categoryParams: ["/album/t167/", "/album/t138/", "/album/t183/", "/album/t175/", "/album/t189/", "/album/t140/", "/album/t146/", "/album/t151/", "/album/t168/", "/album/t173/", "/album/t93/", "/album/t97/", "/album/t115/", "/album/t195/", "/album/t196/", "/album/t184/", "/album/t187/", "/album/t112/", "/album/t186/"],
            },
            {
                name: "风格",
                type: "fixed",
                categories: ["性感", "诱惑", "气质", "清纯", "冷艳", "野性", "萌系", "极品", "萝莉", "童颜巨乳", "大尺度"],
                itemType: "category",
                categoryParams: ["/album/t2/", "/album/t96/", "/album/t104/", "/album/t107/", "/album/t123/", "/album/t141/", "/album/t114/", "/album/t128/", "/album/t171/", "/album/t100/", "/album/t178/"],
            },
            {
                name: "体征",
                type: "fixed",
                categories: ["骨感", "美臀", "肉感", "美腿", "清新", "白嫩", "尤物", "小麦色", "波涛胸涌", "人间胸器", "街拍"],
                itemType: "category",
                categoryParams: ["/album/t88/", "/album/t95/", "/album/t185/", "/album/t166/", "/album/t137/", "/album/t130/", "/album/t149/", "/album/t101/", "/album/t131/", "/album/t143/", "/album/t160/"],
            },
            {
                name: "场景",
                type: "fixed",
                categories: ["浴室", "户外", "沙滩", "泳池", "家居", "私房照", "中国内地"],
                itemType: "category",
                categoryParams: ["/album/t116/", "/album/t126/", "/album/t169/", "/album/t190/", "/album/t161/", "/album/t176/", "/album/t92/"],
            },
            {
                name: "地域",
                type: "fixed",
                categories: ["香港", "澳门", "台湾", "日本", "韩国", "马来西亚", "泰国", "欧美", "混血", "爱蜜社"],
                itemType: "category",
                categoryParams: ["/album/t155/", "/album/t152/", "/album/t165/", "/album/t108/", "/album/t180/", "/album/t90/", "/album/t156/", "/album/t150/", "/album/t191/", "/album/t1/"],
            },
            {
                name: "机构",
                type: "fixed",
                categories: ["尤蜜荟", "蜜桃社", "尤物馆", "美媛馆", "波萝社", "推女郎", "兔几盟", "爱尤物", "尤果网", "青豆客", "推女神", "魅妍社", "头条女神", "克拉女神", "御女郎", "嗲囡囡", "优星馆", "星乐园", "语画界", "秀人网", "影私荟", "治愈系", "糖果画报", "顽味生活", "飞图网", "激萌文化", "模范学院", "花の颜", "YS-Web套图", "DGC套图", "Young Champion", "Bomb.tv", "Sabra.net", "Weekly Young Jump", "Weekly Big Comic Spirits", "@misty", "Weekly Playboy", "Young Magazine"],
                itemType: "category",
                categoryParams: ["/album/t133/", "/album/t110/", "/album/t91/", "/album/t102/", "/album/t119/", "/album/t120/", "/album/t121/", "/album/t127/", "/album/t162/", "/album/t163/", "/album/t192/", "/album/t122/", "/album/t89/", "/album/t94/", "/album/t105/", "/album/t113/", "/album/t135/", "/album/t134/", "/album/t193/", "/album/t147/", "/album/t164/", "/album/t170/", "/album/t144/", "/album/t182/", "/album/t109/", "/album/t125/", "/album/t154/", "/album/t136/", "/album/t172/", "/album/t111/", "/album/t117/", "/album/t132/", "/album/t142/", "/album/t174/", "/album/t177/", "/album/t181/", "/album/t188/", "/album/t145/"],
            },
        ],
        enableRankingPage: false,
    }

    categoryMap = {"高清推荐": "/album/hd/", "秀人网": "/album/t147/", "爱蜜社": "/album/t1/", "头条女神": "/album/t89/", "美媛馆": "/album/t102/", "DGC套图": "/album/t111/", "嗲囡囡": "/album/t113/", "波萝社": "/album/t119/", "魅妍社": "/album/t122/", "爱尤物": "/album/t127/", "尤果网": "/album/t162/", "推女神": "/album/t192/", "丁字裤": "/album/t167/", "比基尼": "/album/t138/", "黑丝": "/album/t183/", "内衣": "/album/t175/", "湿身": "/album/t189/", "旗袍": "/album/t140/", "肚兜": "/album/t146/", "空姐": "/album/t151/", "护士": "/album/t168/", "和服": "/album/t173/", "制服": "/album/t93/", "校服": "/album/t97/", "女仆": "/album/t115/", "瑜伽服": "/album/t195/", "婚纱": "/album/t196/", "拳击宝贝": "/album/t184/", "角色扮演": "/album/t187/", "足球宝贝": "/album/t112/", "篮球宝贝": "/album/t186/", "性感": "/album/t2/", "诱惑": "/album/t96/", "气质": "/album/t104/", "清纯": "/album/t107/", "冷艳": "/album/t123/", "野性": "/album/t141/", "萌系": "/album/t114/", "极品": "/album/t128/", "萝莉": "/album/t171/", "童颜巨乳": "/album/t100/", "大尺度": "/album/t178/", "骨感": "/album/t88/", "美臀": "/album/t95/", "肉感": "/album/t185/", "美腿": "/album/t166/", "清新": "/album/t137/", "白嫩": "/album/t130/", "尤物": "/album/t149/", "小麦色": "/album/t101/", "波涛胸涌": "/album/t131/", "人间胸器": "/album/t143/", "街拍": "/album/t160/", "浴室": "/album/t116/", "户外": "/album/t126/", "沙滩": "/album/t169/", "泳池": "/album/t190/", "家居": "/album/t161/", "私房照": "/album/t176/", "中国内地": "/album/t92/", "香港": "/album/t155/", "澳门": "/album/t152/", "台湾": "/album/t165/", "日本": "/album/t108/", "韩国": "/album/t180/", "马来西亚": "/album/t90/", "泰国": "/album/t156/", "欧美": "/album/t150/", "混血": "/album/t191/", "尤蜜荟": "/album/t133/", "蜜桃社": "/album/t110/", "尤物馆": "/album/t91/", "推女郎": "/album/t120/", "兔几盟": "/album/t121/", "青豆客": "/album/t163/", "克拉女神": "/album/t94/", "御女郎": "/album/t105/", "优星馆": "/album/t135/", "星乐园": "/album/t134/", "语画界": "/album/t193/", "影私荟": "/album/t164/", "治愈系": "/album/t170/", "糖果画报": "/album/t144/", "顽味生活": "/album/t182/", "飞图网": "/album/t109/", "激萌文化": "/album/t125/", "模范学院": "/album/t154/", "花の颜": "/album/t136/", "YS-Web套图": "/album/t172/", "Young Champion": "/album/t117/", "Bomb.tv": "/album/t132/", "Sabra.net": "/album/t142/", "Weekly Young Jump": "/album/t174/", "Weekly Big Comic Spirits": "/album/t177/", "@misty": "/album/t181/", "Weekly Playboy": "/album/t188/", "Young Magazine": "/album/t145/"}

    categoryComics = {
        load: async (category, param, options, page) => {
            const path = (param && param.startsWith("/album/")) ? param : (this.categoryMap[category] || "/album/");
            const r = await this.loadPath(path, page);
            if (!r.comics.length) throw `分类[${category}] 参数[${param}] 路径[${path}] 页[${page}] 解析0`;
            return r;
        },
    }

    search = {
        load: async (keyword, options, page) => this.loadPath(`/search?w=${encodeURIComponent(keyword)}`, page),
        enableTagsSuggestions: false,
    }

    comic = {
        loadInfo: async (id) => {
            const html = await this.fetchHtml(`/album/${id}`);
            const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1] || `图集 ${id}`;
            const girl = html.match(/href=['"]\/girl\/(\d+)['"][^>]*>([^<]+)</);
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
                let added = 0;
                const re = /datafull=['"](?:https?:)?(\/\/img\.xsnvshen\.com\/album\/\d+\/\d+\/\d+\.jpg)['"]/g;
                let m;
                while ((m = re.exec(html)) !== null) {
                    const u = "https:" + m[1];
                    if (!seen.has(u)) { seen.add(u); images.push(u); added++; }
                }
                if (added === 0 || !/pg_next/.test(html)) break;
            }
            if (images.length === 0) throw "没有解析到图片，可能站点改版或被拦截";
            images.sort();
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({ headers: { "Referer": `${this.base}/album/${comicId}` } }),
        onThumbnailLoad: (url) => ({ headers: { "Referer": this.base + "/album/" } }),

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
