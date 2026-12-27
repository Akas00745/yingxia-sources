/** @type {import('./_venera_.js')} */

// 5A 相册 (girl.iaaaaa.com) Venera / 映匣漫画源
// 相册 = 漫画，图片 = 页面。列表/搜索可未登录浏览，看图需要 Yiove 账号登录。

class GirlIaaaaa extends ComicSource {
    name = "5A相册"

    key = "girl_iaaaaa"

    version = "1.4.2"

    minAppVersion = "1.4.0"

    url = "https://muse.ai/files/1517241564809884/2774238066359464/ba06vrdfw61l0yhfztw9af5g/girl_iaaaaa.js"

    apiBase = "https://girl-api.iaaaaa.com"

    siteBase = "https://girl.iaaaaa.com"

    settings = {
        page_size: {
            title: "每页数量",
            type: "select",
            options: [
                { value: "20", text: "20" },
                { value: "50", text: "50" },
            ],
            default: "20",
        },
        token_part1: {
            title: "access_token 第1段",
            type: "input",
            default: "",
        },
        token_part2: {
            title: "access_token 第2段",
            type: "input",
            default: "",
        },
        token_part3: {
            title: "access_token 第3段",
            type: "input",
            default: "",
        },
        token_part4: {
            title: "access_token 第4段",
            type: "input",
            default: "",
        },
        web_login_help: {
            title: "网页登录说明",
            type: "callback",
            buttonText: "查看",
            callback: async () => {
                throw "1. 点下方账号栏的网页链接，在 Safari 打开登录页，自己过 Cloudflare 和验证码并登录；2. 登录后回到 girl.iaaaaa.com 首页，点事先存好的「取token」书签复制 access_token；3. 回映匣粘贴到账号栏点登录。书签地址见我发你的消息。";
            },
        },
        check_login: {
            title: "检查登录状态",
            type: "callback",
            buttonText: "检查",
            callback: async () => {
                if (!this.token) {
                    throw "尚未登录：请在下方「账号」一栏填入 access_token 后点登录";
                }
                const t = this.token;
                let info = "token长度" + t.length + "，段数" + t.split(".").length;
                try {
                    const payload = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
                    if (payload.exp) info += "，过期时间" + new Date(payload.exp * 1000).toLocaleString();
                    if (payload.iss) info += "，签发" + payload.iss;
                } catch (_) { info += "，解码失败"; }
                try {
                    const res = await Network.get(
                        `${this.apiBase}/gallery/e4229382-2d28-4c65-bb57-8d41422edc01`,
                        { ...this.headers, "Authorization": `Bearer ${t}` }
                    );
                    let images = -1;
                    try { images = (JSON.parse(res.body).images || []).length; } catch (_) {}
                    throw info + "；接口状态" + res.status + "，返回图片" + images + "张" + (images > 0 ? "，登录有效可以看图" : "，登录没被接口接受");
                } catch (e) {
                    if (typeof e === "string") throw e;
                    throw info + "；请求失败：" + (e && e.message ? e.message : e);
                }
            },
        },
    }

    get pageSize() {
        return parseInt(this.loadSetting("page_size")) || 20;
    }

    normalizeToken(value) {
        let token = (value || "").replace(/\s+/g, "");
        if (token.startsWith("Bearer ")) token = token.slice(7).trim();
        if (token.startsWith('"') && token.endsWith('"')) {
            try { token = JSON.parse(token); } catch (_) {}
        }
        return token;
    }

    get token() {
        let manual = this.normalizeToken(
            (this.loadSetting("token_part1") || "") + (this.loadSetting("token_part2") || "") + (this.loadSetting("token_part3") || "") + (this.loadSetting("token_part4") || "")
        );
        if (manual) return manual;
        try {
            return this.normalizeToken(this.loadData("access_token"));
        } catch (_) {
            return "";
        }
    }

    // 用一个已知相册验证 token：登录后详情接口才会返回图片列表
    async testToken(token) {
        try {
            const res = await Network.get(
                `${this.apiBase}/gallery/e4229382-2d28-4c65-bb57-8d41422edc01`,
                { ...this.headers, "Authorization": `Bearer ${token}` }
            );
            if (res.status !== 200) return false;
            const data = JSON.parse(res.body);
            return Array.isArray(data.images) && data.images.length > 0;
        } catch (_) {
            return false;
        }
    }

    get headers() {
        let headers = {
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            "Referer": this.siteBase + "/",
            "Accept": "application/json",
        };
        if (this.token) {
            headers["Authorization"] = `Bearer ${this.token}`;
        }
        return headers;
    }

    // 图片 uuid -> 可直接加载的 URL（与官网相同，走 wp.com 图片代理）
    imageUrl(id) {
        if (!id) return "";
        if (id.startsWith("http")) return id;
        let hash = 0;
        for (let i = 0; i < id.length; i++) {
            hash = (hash + id.charCodeAt(i)) % 4;
        }
        return `https://i${hash}.wp.com/girl-api.iaaaaa.com/gallery/redirect/${id}`;
    }

    async apiGet(path) {
        const res = await Network.get(this.apiBase + path, this.headers);
        if (res.status === 401) {
            throw "登录已过期，请在源设置的「账号」一栏重新登录";
        }
        if (res.status !== 200) {
            throw `请求失败: HTTP ${res.status}`;
        }
        return JSON.parse(res.body);
    }

    parseComics(data) {
        return (data.items || []).map((item) => new Comic({
            id: item.id,
            title: item.title,
            cover: this.imageUrl(item.cover_url),
            subtitle: `${item.author || "未知作者"} · ${item.image_count} 图 · ${item.view_count} 浏览`,
        }));
    }

    async loadList(page) {
        const data = await this.apiGet(`/gallery?page=${page}&page_size=${this.pageSize}`);
        return {
            comics: this.parseComics(data),
            maxPage: data.pages || 1,
        };
    }

    account = {
        loginWithWebview: {
            url: "https://girl.iaaaaa.com/login",
            checkStatus: (url, title) => {
                // OAuth 回调: https://girl.iaaaaa.com/callback?code=...&state=...
                // 截获 code 后由源自己向 API 换取 access_token 并保存，
                // 因为官网把 token 存在网页 localStorage 里，源读不到。
                if (url.includes("/callback") && url.includes("code=")) {
                    const code = (url.match(/[?&]code=([^&]+)/) || [])[1];
                    const state = (url.match(/[?&]state=([^&]+)/) || [])[1] || "";
                    if (code && this._exchangingCode !== code) {
                        this._exchangingCode = code;
                        this.exchangeCode(decodeURIComponent(code), decodeURIComponent(state));
                    }
                    return this._loginDone === true;
                }
                // 官网自己完成登录并跳回首页
                if (url.startsWith(this.siteBase) && !url.includes("/login") && !url.includes("/callback")) {
                    return this._loginDone === true || !!this.token;
                }
                return false;
            },
            onLoginSuccess: () => {
                console.log("5A相册登录成功");
            },
        },
        // 映匣不显示网页登录，只显示账号密码 / Cookie 登录，
        // 所以这里提供 access_token 登录：填入官网登录后取得的 token 即可。
        loginWithCookies: {
            fields: ["access_token第1段", "access_token第2段", "access_token第3段"],
            validate: async (values) => {
                const token = this.normalizeToken((values[0] || "") + (values[1] || "") + (values[2] || ""));
                if (!token) return false;
                // 先收下再说，绝不因为探活失败拒绝登录；
                // 是否真的有效可用设置里的「检查登录状态」确认。
                if (token.length >= 20) {
                    this.saveData("access_token", token);
                    this._loginDone = true;
                    return true;
                }
                return false;
            },
        },
        logout: () => {
            this.saveData("access_token", null);
            this._loginDone = false;
            this._exchangingCode = null;
        },
        registerWebsite: "https://girl.iaaaaa.com/login",
    }

    async exchangeCode(code, state) {
        try {
            const res = await Network.get(
                `${this.apiBase}/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
                this.headers
            );
            if (res.status === 200) {
                const data = JSON.parse(res.body);
                if (data.access_token) {
                    this.saveData("access_token", data.access_token);
                    this._loginDone = true;
                    return;
                }
            }
            console.log(`5A相册换取 token 失败: HTTP ${res.status}`);
        } catch (e) {
            console.log(`5A相册换取 token 出错: ${e}`);
        }
    }

    explore = [
        {
            title: "最新相册",
            type: "multiPageComicList",
            load: async (page) => {
                return this.loadList(page);
            },
        },
    ]

    category = {
        title: "5A相册",
        parts: [
            {
                name: "相册",
                type: "fixed",
                categories: ["全部相册"],
                itemType: "category",
                categoryParams: ["all"],
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            return this.loadList(page);
        },
    }

    search = {
        load: async (keyword, options, page) => {
            const data = await this.apiGet(
                `/gallery/search?keyword=${encodeURIComponent(keyword)}&page=${page}&page_size=${this.pageSize}`
            );
            return {
                comics: this.parseComics(data),
                maxPage: data.pages || 1,
            };
        },
        enableTagsSuggestions: false,
    }

    comic = {
        loadInfo: async (id) => {
            const data = await this.apiGet(`/gallery/${id}`);
            const loggedIn = !!this.token;
            if (loggedIn) {
                // 与官网一致，登录后打开相册时上报一次浏览量，失败不影响阅读
                try {
                    Network.post(
                        `${this.apiBase}/gallery/view-counts-plus`,
                        { ...this.headers, "Content-Type": "application/json" },
                        JSON.stringify({ id: id })
                    );
                } catch (_) {}
            }
            return new ComicDetails({
                title: data.title,
                cover: this.imageUrl(data.cover_url),
                description: loggedIn
                    ? `共 ${data.image_count} 张图片 · ${data.view_count} 次浏览`
                    : `共 ${data.image_count} 张图片 · ${data.view_count} 次浏览\n\n未登录只能看列表，看图请先在源设置的「账号」一栏填入 access_token 登录。`,
                tags: {
                    "作者": data.author ? [data.author] : [],
                },
                chapters: {
                    "all": `全部图片（${data.image_count} 张）`,
                },
            });
        },

        loadEp: async (comicId, epId) => {
            const data = await this.apiGet(`/gallery/${comicId}`);
            const images = data.images || [];
            if (images.length === 0) {
                throw "未登录或登录已过期：请先在源设置的「账号」一栏填入 access_token 登录，再重新打开相册";
            }
            return {
                images: images.map((img) => this.imageUrl(img)),
            };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                headers: {
                    "Referer": this.siteBase + "/",
                },
            };
        },

        onThumbnailLoad: (url) => {
            return {
                headers: {
                    "Referer": this.siteBase + "/",
                },
            };
        },

        link: {
            domains: ["girl.iaaaaa.com"],
            linkToId: (url) => {
                const match = url.match(/\/album\/([0-9a-fA-F-]{36})/);
                return match ? match[1] : null;
            },
        },

        enableTagsTranslate: false,
    }
}
