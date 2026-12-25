const mangayomiSources = [{
    "name": "AniWorld (neu)",
    "lang": "de",
    "baseUrl": "https://aniworld.to",
    "apiUrl": "",
    "iconUrl": "https://aniworld.to/favicon-96x96.png",
    "typeSource": "single",
    "itemType": 1,
    "isNsfw": false,
    "version": "1.0.3",
    "dateFormat": "",
    "dateFormatLocale": "",
    "pkgPath": "anime/src/de/aniworld_neu.js"
}];

class DefaultExtension extends MProvider {
    constructor() {
        super();
        this.client = new Client();
    }

    getHeaders(url) {
        return { "Referer": this.source.baseUrl + "/" };
    }

    abs(path) {
        if (!path) return "";
        if (path.startsWith("http")) return path;
        return this.source.baseUrl + (path.startsWith("/") ? "" : "/") + path;
    }

    // Alte URLs (/anime/stream/slug/...) auf neue Struktur abbilden und Slug liefern
    slugOf(url) {
        const m = url.replace(/^https?:\/\/[^/]+/, "").replace("/anime/stream/", "/anime/").match(/\/anime\/([^/?#]+)/);
        return m ? m[1] : url;
    }

    poster(id) {
        return `${this.source.baseUrl}/media/images/channel/desktop/${id}?format=jpg`;
    }

    async getPopular(page) {
        const res = await this.client.get(this.source.baseUrl + "/beliebte-animes");
        const doc = new Document(res.body);
        const list = [];
        const seen = {};
        for (const a of doc.select("a.show-card")) {
            const slug = this.slugOf(a.attr("href"));
            if (seen[slug]) continue;
            seen[slug] = true;
            const img = a.selectFirst("img");
            list.push({
                name: img ? img.attr("alt") : a.text.trim(),
                imageUrl: img ? this.abs(img.attr("data-src") || img.attr("src")) : "",
                link: `${this.source.baseUrl}/anime/${slug}`
            });
        }
        return { list: list, hasNextPage: false };
    }

    get supportsLatest() {
        return true;
    }

    async getLatestUpdates(page) {
        const res = await this.client.get(this.source.baseUrl + "/neue-episoden");
        const doc = new Document(res.body);
        const seen = {};
        const items = [];
        for (const a of doc.select("a[href*='/episode-']")) {
            const slug = this.slugOf(a.attr("href"));
            const name = a.text.trim();
            if (!name || seen[slug]) continue;
            seen[slug] = true;
            items.push({ slug, name });
            if (items.length >= 40) break;
        }
        // Cover über die Such-API nachladen
        const list = await Promise.all(items.map(async (it) => {
            let imageUrl = "";
            try {
                const r = await this.client.get(`${this.source.baseUrl}/api/search/suggest?term=${encodeURIComponent(it.name)}`, { "Accept": "application/json" });
                const hit = (JSON.parse(r.body).shows || []).find(s => s.url === `/anime/${it.slug}`);
                if (hit) imageUrl = this.poster(hit.poster);
            } catch (e) { }
            return { name: it.name, imageUrl, link: `${this.source.baseUrl}/anime/${it.slug}` };
        }));
        return { list: list, hasNextPage: false };
    }

    async search(query, page, filters) {
        const res = await this.client.get(
            `${this.source.baseUrl}/api/search/suggest?term=${encodeURIComponent(query)}`,
            { "Accept": "application/json" });
        const shows = JSON.parse(res.body).shows || [];
        return {
            list: shows.map(s => ({ name: s.name, imageUrl: this.poster(s.poster), link: this.abs(s.url) })),
            hasNextPage: false
        };
    }

    parseEpisodes(doc, seasonNum) {
        const eps = [];
        for (const row of doc.select("tr.episode-row")) {
            const onclick = row.attr("onclick") || "";
            const m = onclick.match(/'([^']+)'/);
            if (!m) continue;
            const num = (row.selectFirst("th.episode-number-cell") || {}).text || "";
            const ger = row.selectFirst(".episode-title-ger");
            const eng = row.selectFirst(".episode-title-eng");
            let title = ger ? ger.text.trim() : "";
            if (!title && eng) title = eng.text.trim();
            const prefix = seasonNum === 0 ? `Film ${num.trim()}` : `Staffel ${seasonNum} Folge ${num.trim()}`;
            eps.push({ name: title ? `${prefix} : ${title}` : prefix, url: this.abs(m[1]) });
        }
        return eps;
    }

    async getDetail(url) {
        const slug = this.slugOf(url);
        const base = `${this.source.baseUrl}/anime/${slug}`;
        const res = await this.client.get(base);
        const doc = new Document(res.body);

        const title = (doc.selectFirst("h1.series-hero__title") || {}).text || slug;
        const img = doc.selectFirst(".series-hero__poster img");
        const desc = doc.selectFirst("[data-desc-body]");
        const genre = doc.select(".series-hero__genres a.series-genre-tag").map(e => e.text.trim()).filter(g => g);

        const seasons = doc.select("#season-nav a[data-season-pill]").map(a => ({
            num: parseInt(a.attr("data-season-pill")),
            href: this.abs(a.attr("href"))
        }));
        // Reguläre Staffeln zuerst, Filme (Staffel 0) zuletzt
        seasons.sort((x, y) => (x.num === 0 ? 1e6 : x.num) - (y.num === 0 ? 1e6 : y.num));

        let episodes = [];
        if (seasons.length === 0) {
            episodes = this.parseEpisodes(doc, 1);
        } else {
            const pages = await Promise.all(seasons.map(s => this.client.get(s.href)));
            seasons.forEach((s, i) => {
                episodes = episodes.concat(this.parseEpisodes(new Document(pages[i].body), s.num));
            });
        }
        episodes.reverse();

        return {
            name: title.trim(),
            imageUrl: img ? this.abs(img.attr("data-src") || img.attr("src")) : "",
            description: desc ? desc.text.trim() : "",
            genre: genre,
            status: 5,
            link: base,
            episodes: episodes
        };
    }

    async resolveRedirect(path) {
        const c = new Client({ "useDartHttpClient": true, "followRedirects": false });
        const r = await c.get(this.abs(path), { "Referer": this.source.baseUrl + "/" });
        const h = r.headers || {};
        const loc = h.location || h.Location || null;
        if (!loc && r.body && r.body.includes("frameBridge")) throw new Error("GATE");
        return loc;
    }

    async vidmoly(url, prefix) {
        const r = await this.client.get(url, { "Referer": this.source.baseUrl + "/" });
        const m = r.body.match(/file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/);
        if (!m) return [];
        // Mangayomi lädt HLS nur herunter, wenn url oder originalUrl auf ".m3u8" ENDET. Mit Token
        // (?t=...) klappt sonst nur das Abspielen. Geladen wird weiterhin url.
        return [{
            url: m[1], originalUrl: m[1].split(/[?#]/)[0], quality: `${prefix}Vidmoly`,
            headers: { "Referer": "https://vidmoly.net/", "Origin": "https://vidmoly.net" }
        }];
    }

    // Base64 without atob: QuickJS in Mangayomi has no browser globals.
    b64decode(s) {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        s = s.replace(/[^A-Za-z0-9+/]/g, "");
        let out = "", buf = 0, bits = 0;
        for (const c of s) {
            buf = (buf << 6) | chars.indexOf(c);
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out += String.fromCharCode((buf >> bits) & 0xff);
            }
        }
        return out;
    }

    // Own VOE decoder: Mangayomi's built-in one expects the loader script directly
    // after the JSON payload, but VOE now puts another script in between (Dec 2026).
    async voe(url, prefix) {
        let res = await this.client.get(url);
        let body = res.body;
        const jump = body.match(/window\.location\.href = '([^']+)'/);
        if (jump && body.includes("typeof localStorage")) {
            url = jump[1];
            body = (await this.client.get(url)).body;
        }
        const payload = body.match(/<script type="application\/json">([\s\S]*?)<\/script>/);
        const loaderSrc = body.match(/<script[^>]*src="([^"]*\/loader[^"]*)"/);
        if (!payload || !loaderSrc) return [];
        const origin = url.match(/^https?:\/\/[^/]+/)[0];
        const loaderUrl = loaderSrc[1].startsWith("http") ? loaderSrc[1] : origin + loaderSrc[1];
        const loader = (await this.client.get(loaderUrl)).body;
        const table = loader.match(/\[(?:'\W{2}'\s*(?:,\s*|\])){1,9}/);
        if (!table) return [];
        const markers = (table[0].match(/'([^']+)'/g) || []).map(m => m.slice(1, -1));

        let enc = JSON.parse(payload[1])[0].replace(/[a-zA-Z]/g, c => {
            const base = c <= "Z" ? 65 : 97;
            return String.fromCharCode((c.charCodeAt(0) - base + 13) % 26 + base);
        });
        for (const m of markers) enc = enc.split(m).join("");
        const shifted = this.b64decode(enc);
        const reversed = shifted.split("").map(c => String.fromCharCode(c.charCodeAt(0) - 3)).reverse().join("");
        const data = JSON.parse(this.b64decode(reversed));
        const src = data.source || data.file || data.direct_access_url;
        if (!src) return [];
        const headers = { "Referer": origin + "/" };
        const videos = [{ url: src, originalUrl: src, quality: `${prefix}VOE`, headers }];
        // VOE-HLS hat getrennte Tonspur und Init-Segment, beides kann Mangayomis Downloader nicht.
        // Die MP4 (480p) steht deshalb dahinter: Gestreamt wird der erste Eintrag, geladen die MP4.
        const mp4 = data.direct_access_url;
        if (mp4 && mp4 !== src && /\.mp4$/.test(mp4.split(/[?#]/)[0])) {
            videos.push({ url: mp4, originalUrl: mp4, quality: `${prefix}VOE MP4 (Download)`, headers });
        }
        return videos;
    }

    async extract(host, url, prefix) {
        const h = host.toLowerCase();
        if (h.includes("voe")) return await this.voe(url, prefix);
        if (h.includes("filemoon")) return (await filemoonExtractor(url, prefix, "")) || [];
        if (h.includes("dood")) return (await doodExtractor(url, prefix)) || [];
        if (h.includes("vidmoly")) return await this.vidmoly(url, prefix);
        if (h.includes("streamtape")) return (await streamTapeExtractor(url, prefix)) || [];
        return [];
    }

    async getVideoList(url) {
        url = this.abs(url.replace(/^https?:\/\/[^/]+/, "").replace("/anime/stream/", "/anime/"));
        const res = await this.client.get(url);
        const doc = new Document(res.body);
        const prefLang = new SharedPreferences().get("preferred_lang") || "Synchron";
        const prefHost = new SharedPreferences().get("preferred_host") || "VOE";

        const entries = doc.select("button.hb-host-item").map(b => ({
            host: b.attr("data-provider-name") || "",
            lang: b.attr("data-language-label") || "",
            play: b.attr("data-play-url") || ""
        })).filter(e => e.play);

        // Nur unterstützte Hoster, bevorzugte zuerst. Doodstream fehlt bewusst: dessen CDN
        // nimmt Verbindungen an und antwortet nie, der Player wartet dann endlos.
        const supported = ["voe", "vidmoly", "filemoon", "streamtape"];
        const score = e => (e.lang.includes(prefLang) ? 0 : 2) + (e.host.toLowerCase() === prefHost.toLowerCase() ? 0 : 1);
        const candidates = entries
            .filter(e => supported.some(s => e.host.toLowerCase().includes(s)))
            .sort((a, b) => score(a) - score(b));

        // AniWorld begrenzt die Weiterleitungen pro Verbindung (danach Captcha).
        // Deshalb nacheinander abfragen und beim ersten funktionierenden Hoster aufhören.
        const maxTries = parseInt(new SharedPreferences().get("max_hosts") || "2");
        let tries = 0;
        for (const e of candidates) {
            if (tries >= maxTries) break;
            tries++;
            let target;
            try {
                target = await this.resolveRedirect(e.play);
            } catch (err) {
                if (String(err.message || err).includes("GATE")) {
                    throw new Error("AniWorld verlangt eine Bestätigung (Captcha). Bitte über 'Webview' die Folge öffnen, einen Hoster anklicken, die Prüfung lösen und dann erneut versuchen.");
                }
                continue;
            }
            if (!target) continue;
            try {
                const langShort = e.lang.replace("Deutsch · Synchron", "DUB").replace("Deutsch · Untertitel", "GerSub").replace("Englisch · Untertitel", "EngSub");
                const vids = await this.extract(e.host, target, `${langShort} - `);
                if (vids && vids.length) return vids;
            } catch (err) { }
        }
        return [];
    }

    getFilterList() {
        return [];
    }

    getSourcePreferences() {
        return [
            {
                key: "preferred_lang",
                listPreference: {
                    title: "Bevorzugte Sprache",
                    summary: "",
                    valueIndex: 0,
                    entries: ["Deutsch (Dub)", "Deutsche Untertitel", "Englische Untertitel"],
                    entryValues: ["Deutsch · Synchron", "Deutsch · Untertitel", "Englisch · Untertitel"]
                }
            },
            {
                key: "preferred_host",
                listPreference: {
                    title: "Bevorzugter Hoster",
                    summary: "",
                    valueIndex: 0,
                    entries: ["VOE", "Vidmoly", "Filemoon"],
                    entryValues: ["VOE", "Vidmoly", "Filemoon"]
                }
            },
            {
                key: "max_hosts",
                listPreference: {
                    title: "Max. Hoster pro Folge",
                    summary: "Weniger = seltener Captcha",
                    valueIndex: 1,
                    entries: ["1", "2", "3"],
                    entryValues: ["1", "2", "3"]
                }
            }
        ];
    }
}
