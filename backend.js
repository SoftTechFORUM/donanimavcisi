/* DonanımAvcısı — ortak yardımcılar ve forum veri katmanı.
   Firebase yapılandırılmışsa Firestore + Auth, değilse tarayıcı-içi demo depolama kullanılır. */
(function () {
  "use strict";

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const mdToHtml = src => {
    const raw = window.marked ? marked.parse(String(src || "")) : esc(src || "");
    return window.DOMPurify ? DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } }) : esc(src || "");
  };

  const AV_COLORS = ["#a855f7", "#d946ef", "#7c3aed", "#c026d3", "#9333ea", "#6366f1", "#e879f9"];
  const avatarColor = name => AV_COLORS[[...String(name || "?")].reduce((a, c) => a + c.charCodeAt(0), 0) % AV_COLORS.length];
  const initials = name => String(name || "?").trim().charAt(0).toUpperCase() || "?";

  const timeAgo = ts => {
    if (!ts) return "";
    const diff = Date.now() - Number(ts);
    if (diff < 0 || diff < 60000) return "az önce";
    if (diff < 3600000) return Math.floor(diff / 60000) + " dk önce";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " sa önce";
    if (diff < 2 * 86400000) return "dün";
    return new Date(Number(ts)).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  };
  const fullDate = ts => ts ? new Date(Number(ts)).toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const nfmt = n => Number(n || 0).toLocaleString("tr-TR");
  const CPS_DURATIONS = [1, 5, 10, 15, 30];
  const cpsDuration = v => CPS_DURATIONS.includes(Number(v)) ? Number(v) : 5;
  const uid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);

  const httpUrl = s => {
    const v = String(s || "").trim();
    return /^https?:\/\/\S+$/i.test(v) ? v : "";
  };
  const imgSrc = s => {
    const v = String(s || "").trim();
    if (/^https?:\/\/\S+$/i.test(v)) return v;
    if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(v) && v.length <= 900000) return v;
    if (/^[a-z0-9._/-]+\.(png|jpe?g|gif|webp|svg|avif)(\?\S*)?$/i.test(v)) return v;
    return "";
  };

  const CONFIG_URL = "firebase-config.json";
  async function loadConfig() {
    try { return await (await fetch(CONFIG_URL, { cache: "no-store" })).json(); } catch { return null; }
  }
  const configured = cfg => !!(cfg && cfg.apiKey && cfg.projectId && cfg.appId);

  const ERROR_MAP = {
    "auth/invalid-email": "E-posta adresi geçersiz.",
    "auth/user-not-found": "Bu e-posta ile kayıtlı hesap yok.",
    "auth/wrong-password": "Şifre hatalı.",
    "auth/invalid-credential": "E-posta veya şifre hatalı.",
    "auth/email-already-in-use": "Bu e-posta zaten kayıtlı. Giriş yapmayı dene.",
    "auth/weak-password": "Şifre en az 6 karakter olmalı.",
    "auth/operation-not-allowed": "Bu giriş yöntemi kapalı. Firebase Console → Authentication → Sign-in method → Email/Password (veya Anonymous) seçeneğini etkinleştir.",
    "auth/admin-restricted-operation": "Anonim giriş kapalı. Firebase Console → Authentication → Sign-in method → Anonymous'u etkinleştir.",
    "auth/unauthorized-domain": "Bu alan adı Firebase'de yetkili değil. Firebase Console → Authentication → Settings → Authorized domains listesine sitenin alan adını ekle (örn. kullanici.github.io).",
    "auth/too-many-requests": "Çok fazla deneme yapıldı; biraz sonra tekrar dene.",
    "auth/network-request-failed": "Ağ hatası. İnternet bağlantını kontrol et.",
    "auth/api-key-not-valid": "API anahtarı geçersiz. firebase-config.json içindeki apiKey değerini kontrol et.",
    "permission-denied": "Firestore izni yok. Firebase Console → Databases & Storage → Firestore → Rules sekmesine firebase-rules.txt içeriğini yapıştırıp Publish et.",
    "unavailable": "Firebase'e ulaşılamadı. İnternet bağlantısını ve proje ayarlarını kontrol et."
  };
  const authErrMsg = e => {
    const code = e && (e.code || "");
    return ERROR_MAP[code] || (e && e.message ? e.message : "Bilinmeyen hata.");
  };

  const DEFAULT_CATEGORIES = [
    { id: "duyurular", name: "Duyurular", desc: "Site haberleri ve duyurular", order: 1 },
    { id: "donanim", name: "Donanım", desc: "Ekran kartı, işlemci, anakart ve daha fazlası", order: 2 },
    { id: "yazilim", name: "Yazılım", desc: "İşletim sistemleri, programlar, kod", order: 3 },
    { id: "oyun", name: "Oyun", desc: "Oyunlar, performans ve sistem toplama", order: 4 },
    { id: "rehberler", name: "Rehberler", desc: "Adım adım anlatımlar ve nasıl yapılır konuları", order: 5 },
    { id: "sohbet", name: "Sohbet", desc: "Serbest konular, gündelik muhabbet", order: 6 }
  ];

  const DEFAULT_PAGE = {
    teknoloji: {
      title: "Teknoloji",
      body: "## Teknoloji Gündemi\n\nBurası DonanımAvcısı'nın teknoloji sayfası. İçeriği yönetim panelinden (**Sayfalar → Teknoloji**) düzenleyebilirsin.\n\n- Yeni donanım haberleri\n- İncelemeler ve karşılaştırmalar\n- Gündemdeki teknoloji konuları\n\n> Bu sayfa Markdown ile yazılır; başlık, liste, bağlantı ve görsel ekleyebilirsin."
    }
  };

  const DEFAULT_WELCOME = {
    title: "DonanımAvcısı Forum'a hoş geldiniz",
    body: "Bu forumda donanım, yazılım, oyun ve teknoloji üzerine **herkes** konu açabilir.\n\n## Nasıl paylaşım yapılır?\n\n1. Sağ üstten **giriş yap** ya da **misafir** olarak devam et.\n2. **+ Yeni konu** ile başlık ve mesajını yaz.\n3. Beğendiğin konulara yanıt ver.\n\n> Kurallar: saygılı ol, konu başlığını açıklayıcı yaz, aynı konuyu tekrar açma."
  };

  const DEFAULT_SITE = {
    title: "DonanımAvcısı",
    tagline: "Teknoloji Forumu",
    description: "Donanım, yazılım ve teknoloji üzerine herkesin konu açabildiği topluluk forumu.",
    logo: "images/logo.png",
    accent: "#a855f7",
    accent2: "#d946ef",
    heroTitle: "",
    heroText: "Giriş yap ya da misafir olarak katıl; herkes konu açabilir.",
    heroBtn1: "+ Konu aç",
    heroBtn2: "Teknoloji sayfası",
    heroBtn2Href: "#/sayfa/teknoloji",
    showStats: true,
    showCategories: true,
    showLatest: true,
    newsHeading: "Son haberler",
    newsNavLinks: [
      { label: "Haberler", href: "index.html" },
      { label: "Forum", href: "forum.html" },
      { label: "İndir", href: "indir.html" }
    ],
    navLinks: [
      { label: "Haberler", href: "index.html" },
      { label: "Forum", href: "#/" },
      { label: "Üyeler", href: "#/uyeler" },
      { label: "Rütbeler", href: "#/rutbeler" },
      { label: "CPS", href: "#/cps" },
      { label: "Teknoloji", href: "#/sayfa/teknoloji" },
      { label: "Kurallar", href: "#/kurallar" },
      { label: "İndir", href: "indir.html" }
    ],
    announcement: { enabled: false, text: "" },
    promo: {
      enabled: true,
      title: "DonanımAvcısı uygulamaları",
      text: "Windows, Android, macOS ve Linux sürümleri hazır.",
      label: "Uygulamaları gör",
      url: "indir.html"
    },
    footerText: "herkesin paylaştığı teknoloji topluluğu",
    footerLinks: [
      { label: "Haberler", href: "index.html" },
      { label: "Üyeler", href: "#/uyeler" },
      { label: "Rütbeler", href: "#/rutbeler" },
      { label: "CPS", href: "#/cps" },
      { label: "Kurallar", href: "#/kurallar" },
      { label: "İndir", href: "indir.html" }
    ],
    rulesTitle: "Forum kuralları",
    rulesText: "",
    customCss: ""
  };

  /* ==================== DEMO (Firebase yoksa) ==================== */
  function demoBackend() {
    const KEY = "da.";
    const raw = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
    const put = (k, v) => { localStorage.setItem(KEY + k, JSON.stringify(v)); notify(); };
    const del = k => { localStorage.removeItem(KEY + k); notify(); };

    // Eski tek tablolu kayıtları (anahtar = uid) 5 sn tablosuna taşır
    const cpsEntries = sec => {
      const all = Object.entries(raw("cps", {}));
      const prefix = sec + ":";
      const out = all.filter(([k]) => k.startsWith(prefix)).map(([, s]) => ({ ...s, duration: sec }));
      if (sec === 5) {
        const byUid = new Map(out.map(r => [r.uid, r]));
        all.filter(([k]) => !k.includes(":")).forEach(([, s]) => {
          const cur = byUid.get(s.uid);
          if (!cur) {
            const rec = { ...s, duration: 5 };
            out.push(rec); byUid.set(s.uid, rec);
          } else if ((Number(s.score) || 0) > (Number(cur.score) || 0)) {
            Object.assign(cur, { ...s, duration: 5 });
          }
        });
      }
      return out.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
    };

    const subs = { categories: new Set(), topics: new Set(), replies: new Map(), pages: new Set(), config: new Set(), auth: new Set(), news: new Set() };

    function notify() {
      subs.categories.forEach(cb => cb(getCats()));
      subs.topics.forEach(cb => cb(getTopics()));
      subs.replies.forEach((set, id) => set.forEach(cb => cb(getReplies(id))));
      subs.pages.forEach(cb => cb(Object.values(raw("pages", {})).map(p => ({ ...p }))));
      subs.config.forEach(cb => cb(raw("config", {})));
      subs.news.forEach(cb => cb(getNews()));
      subs.auth.forEach(cb => cb(currentUser()));
    }
    addEventListener("storage", e => { if (e.key && e.key.startsWith(KEY)) notify(); });

    if (!raw("seeded", false)) {
      const now = Date.now();
      localStorage.setItem(KEY + "categories", JSON.stringify(DEFAULT_CATEGORIES));
      localStorage.setItem(KEY + "topics", JSON.stringify([{
        id: "demo-hosgeldin", catId: "duyurular", title: DEFAULT_WELCOME.title, body: DEFAULT_WELCOME.body,
        authorUid: "demo-yonetim", authorName: "DonanımAvcısı", guest: false,
        createdAt: now, lastReplyAt: now, replyCount: 0
      }]));
      localStorage.setItem(KEY + "pages", JSON.stringify(
        Object.fromEntries(Object.entries(DEFAULT_PAGE).map(([id, p]) => [id, { id, ...p }]))
      ));
      localStorage.setItem(KEY + "config", JSON.stringify(DEFAULT_SITE));
      localStorage.setItem(KEY + "seeded", "true");
    }
    if (!raw("users", null)) {
      const now = Date.now();
      localStorage.setItem(KEY + "users", JSON.stringify({
        "demo-yonetim": {
          uid: "demo-yonetim", name: "DonanımAvcısı",
          bio: "DonanımAvcısı forumunun kurucusu. Donanım, yazılım ve teknoloji üzerine paylaşımlar yapıyor.",
          avatar: "images/logo.png", banner: "", location: "", website: "", signature: "",
          guest: false, createdAt: now - 30 * 86400000, updatedAt: now, topicCount: 1, replyCount: 0
        }
      }));
    }
    if (!raw("bans", null)) localStorage.setItem(KEY + "bans", JSON.stringify({}));
    if (!raw("news", null)) localStorage.setItem(KEY + "news", JSON.stringify({}));    if (!raw("roles", null)) localStorage.setItem(KEY + "roles", JSON.stringify({ "demo-yonetim": "admin" }));
    else {
      const seedRoles = raw("roles", {});
      if (seedRoles["demo-yonetim"] !== "admin") { seedRoles["demo-yonetim"] = "admin"; localStorage.setItem(KEY + "roles", JSON.stringify(seedRoles)); }
    }
    if (!raw("accounts", null)) localStorage.setItem(KEY + "accounts", JSON.stringify({}));
    const seedAccounts = raw("accounts", {});
    if (!seedAccounts["admin@demo.local"] || seedAccounts["admin@demo.local"].uid !== "demo-yonetim") {
      seedAccounts["admin@demo.local"] = { uid: "demo-yonetim", name: "DonanımAvcısı" };
      localStorage.setItem(KEY + "accounts", JSON.stringify(seedAccounts));
    }

    const getCats = () => raw("categories", []).slice().sort((a, b) => a.order - b.order);
    const getTopics = () => raw("topics", []).slice().sort((a, b) => (b.lastReplyAt || 0) - (a.lastReplyAt || 0));
    const getReplies = id => raw("replies." + id, []).slice().sort((a, b) => a.createdAt - b.createdAt);
    const getNews = () => Object.values(raw("news", {})).map(n => ({ ...n, id: n.id })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const currentUser = () => raw("auth", null);
    const getUsers = () => raw("users", {});
    const getRoles = () => raw("roles", {});
    const roleOf = id => getRoles()[id] || "member";
    const setRoleData = (id, role) => {
      const roles = getRoles();
      if (role === "admin" || role === "mod") roles[id] = role;
      else delete roles[id];
      put("roles", roles);
    };
    const activeBanOf = id => {
      const b = raw("bans", {})[id];
      if (!b) return null;
      return (!b.until || Number(b.until) > Date.now()) ? { id, uid: id, ...b } : null;
    };
    const ensureProfile = u => {
      const users = getUsers();
      if (!users[u.uid]) {
        users[u.uid] = {
          uid: u.uid, name: u.name, bio: "", avatar: "", banner: "", location: "", website: "", signature: "",
          guest: !!u.guest, createdAt: Date.now(), updatedAt: Date.now(), topicCount: 0, replyCount: 0
        };
        put("users", users);
      }
      return users[u.uid];
    };
    const bumpUser = (id, field, n) => {
      const users = getUsers();
      if (!users[id]) return;
      users[id][field] = Math.max(0, (Number(users[id][field]) || 0) + n);
      put("users", users);
    };

    return {
      mode: "demo",
      getDataError: () => "",
      async diagnose() {
        return [
          { name: "config/site okuma", ok: true },
          { name: "news okuma", ok: true },
          { name: "users liste", ok: true },
          { name: "categories okuma", ok: true },
          { name: "pages okuma", ok: true }
        ];
      },
      async isAdmin() { const u = currentUser(); return !!(u && roleOf(u.uid) === "admin"); },
      onAuth(cb) { subs.auth.add(cb); cb(currentUser()); return () => subs.auth.delete(cb); },
      async login(email) {
        const key = String(email || "").toLowerCase();
        const accounts = raw("accounts", {});
        if (key === "admin@demo.local") accounts[key] = { uid: "demo-yonetim", name: "DonanımAvcısı" };
        if (!accounts[key]) {
          accounts[key] = { uid: "uy-" + uid(), name: String(email || "").split("@")[0] || "Üye" };
        }
        put("accounts", accounts);
        const a = accounts[key];
        const u = { uid: a.uid, name: a.name, email, guest: false };
        put("auth", u); ensureProfile(u); return u;
      },
      async register(name, email) {
        const key = String(email || "").toLowerCase();
        const accounts = raw("accounts", {});
        const a = accounts[key] || { uid: "uy-" + uid(), name };
        a.name = name || a.name;
        accounts[key] = a;
        put("accounts", accounts);
        const u = { uid: a.uid, name: a.name, email, guest: false };
        put("auth", u);
        const p = ensureProfile(u);
        const users = getUsers();
        if (users[a.uid] && name) { users[a.uid].name = name; put("users", users); }
        if (p && name) u.name = name;
        return u;
      },
      async guest(name) {
        const u = { uid: "ms-" + uid(), name, guest: true };
        put("auth", u); ensureProfile(u); return u;
      },
      async logout() { del("auth"); },

      watchCategories(cb) { subs.categories.add(cb); cb(getCats()); return () => subs.categories.delete(cb); },
      watchTopics(cb) { subs.topics.add(cb); cb(getTopics()); return () => subs.topics.delete(cb); },
      watchReplies(topicId, cb) {
        if (!subs.replies.has(topicId)) subs.replies.set(topicId, new Set());
        subs.replies.get(topicId).add(cb);
        cb(getReplies(topicId));
        return () => { const s = subs.replies.get(topicId); if (s) { s.delete(cb); if (!s.size) subs.replies.delete(topicId); } };
      },

      async getTopic(id) { return getTopics().find(t => t.id === id) || null; },
      async createTopic({ catId, title, body, format }) {
        const u = currentUser();
        if (!u) throw new Error("Yazmak için giriş yapmalısın.");
        const ban = activeBanOf(u.uid);
        if (ban) throw new Error("Hesabın askıya alındı" + (ban.reason ? ": " + ban.reason : "."));
        const t = { id: uid(), catId, title, body, format: format === "markdown" ? "markdown" : "plain", authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: Date.now(), lastReplyAt: Date.now(), replyCount: 0 };
        put("topics", [...raw("topics", []), t]);
        bumpUser(u.uid, "topicCount", 1);
        return t.id;
      },
      async createReply(topicId, body) {
        const u = currentUser();
        if (!u) throw new Error("Yanıtlamak için giriş yapmalısın.");
        const ban = activeBanOf(u.uid);
        if (ban) throw new Error("Hesabın askıya alındı" + (ban.reason ? ": " + ban.reason : "."));
        const topics = raw("topics", []);
        const t = topics.find(x => x.id === topicId);
        if (!t) throw new Error("Konu bulunamadı.");
        if (t.locked) throw new Error("Konu kilitli; yanıt yazılamaz.");
        const r = { id: uid(), body, format: "plain", authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: Date.now() };
        put("replies." + topicId, [...raw("replies." + topicId, []), r]);
        t.replyCount = (t.replyCount || 0) + 1;
        t.lastReplyAt = Date.now();
        put("topics", topics);
        bumpUser(u.uid, "replyCount", 1);
      },
      async setTopicFlags(id, patch) {
        const cu = currentUser();
        const role = cu ? roleOf(cu.uid) : "";
        if (role !== "admin" && role !== "mod") throw new Error("Yönetici yetkisi gerekli.");
        const topics = getTopics();
        const t = topics.find(x => x.id === id);
        if (!t) throw new Error("Konu bulunamadı.");
        if (patch.pinned != null) t.pinned = !!patch.pinned;
        if (patch.locked != null) t.locked = !!patch.locked;
        put("topics", topics);
      },
      async deleteTopic(topicId) {
        const cu = currentUser(); const role = cu ? roleOf(cu.uid) : "";
        if (role !== "admin" && role !== "mod") throw new Error("Yetkin yok.");
        if (activeBanOf(cu.uid)) throw new Error("Hesabın askıya alındı.");
        const topics = raw("topics", []);
        const t = topics.find(x => x.id === topicId);
        del("replies." + topicId);
        put("topics", topics.filter(x => x.id !== topicId));
        if (t && t.authorUid) bumpUser(t.authorUid, "topicCount", -1);
      },
      async deleteReply(topicId, replyId) {
        const cu = currentUser(); const role = cu ? roleOf(cu.uid) : "";
        if (role !== "admin" && role !== "mod") throw new Error("Yetkin yok.");
        if (activeBanOf(cu.uid)) throw new Error("Hesabın askıya alındı.");
        const list = raw("replies." + topicId, []);
        const r = list.find(x => x.id === replyId);
        put("replies." + topicId, list.filter(x => x.id !== replyId));
        const topics = raw("topics", []);
        const t = topics.find(x => x.id === topicId);
        if (t) { t.replyCount = Math.max(0, (t.replyCount || 1) - 1); put("topics", topics); }
        if (r && r.authorUid) bumpUser(r.authorUid, "replyCount", -1);
      },

      async getProfile(id) { return getUsers()[id] || null; },
      async getProfiles(ids) {
        const users = getUsers(), out = {};
        (ids || []).forEach(id => { if (users[id]) out[id] = users[id]; });
        return out;
      },
      async saveProfile(patch) {
        const u = currentUser();
        if (!u) throw new Error("Giriş yapmalısın.");
        const users = getUsers();
        const cur = users[u.uid] || ensureProfile(u);
        const lim = { name: 40, bio: 400, avatar: 80000, banner: 450000, location: 60, website: 200, signature: 300 };
        for (const k of Object.keys(lim)) {
          if (patch[k] == null) continue;
          if (k === "avatar" || k === "banner") {
            const v = String(patch[k]);
            if (v.length > lim[k]) throw new Error(k === "avatar" ? "Avatar görseli çok büyük." : "Banner görseli çok büyük.");
            cur[k] = v;
          } else cur[k] = String(patch[k]).trim().slice(0, lim[k]);
        }
        if (!cur.name || cur.name.length < 2) throw new Error("Görünen ad en az 2 karakter olmalı.");
        cur.updatedAt = Date.now();
        users[u.uid] = cur;
        put("users", users);
        u.name = cur.name;
        put("auth", u);
        return cur;
      },
      async listUsers() { return Object.values(getUsers()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); },
      async countUsers() { return Object.keys(getUsers()).length; },
      async recountActivity() {
        const cu = currentUser();
        if (!cu || roleOf(cu.uid) !== "admin") throw new Error("Yönetici yetkisi gerekli.");
        const users = getUsers();
        Object.values(users).forEach(u => { u.topicCount = 0; u.replyCount = 0; });
        const topics = raw("topics", []);
        topics.forEach(t => {
          if (t.authorUid && users[t.authorUid]) users[t.authorUid].topicCount++;
          const replies = raw("replies." + t.id, []);
          t.replyCount = replies.length;
          replies.forEach(r => { if (r.authorUid && users[r.authorUid]) users[r.authorUid].replyCount++; });
        });
        put("users", users);
        put("topics", topics);
        return { users: Object.keys(users).length, topics: topics.length };
      },
      async listCps(duration = 5) {
        const sec = cpsDuration(duration);
        return cpsEntries(sec).slice(0, 50);
      },
      async getCpsChampion(duration = 5) {
        const sec = cpsDuration(duration);
        return cpsEntries(sec)[0] || null;
      },
      async saveCps(score, duration = 5) {
        const u = currentUser();
        if (!u) throw new Error("Rekor kaydetmek için giriş yapmalısın.");
        if (activeBanOf(u.uid)) throw new Error("Hesabın askıya alındı; rekor kaydedilemez.");
        const sec = cpsDuration(duration);
        const n = Math.max(0, Math.min(sec * 30, Math.floor(Number(score) || 0)));
        const scores = raw("cps", {});
        const key = sec + ":" + u.uid;
        const old = scores[key];
        if (old && Number(old.score) >= n) return { saved: false, best: Number(old.score) };
        const profile = getUsers()[u.uid] || {};
        scores[key] = {
          uid: u.uid, name: String(profile.name || u.name || "Üye").trim().slice(0, 40) || "Üye",
          score: n, cps: Math.round((n / sec) * 10) / 10, duration: sec, updatedAt: Date.now()
        };
        put("cps", scores);
        return { saved: true, best: n };
      },
      async getUserTopics(id) { return getTopics().filter(t => t.authorUid === id).slice(0, 40); },
      async getBan(id) { return activeBanOf(id); },
      async listBans() { return Object.entries(raw("bans", {})).map(([id, b]) => ({ id, uid: id, ...b })); },
      async banUser(id, { reason, days } = {}) {
        const cu = currentUser();
        if (!cu || roleOf(cu.uid) !== "admin") throw new Error("Yönetici yetkisi gerekli.");
        if (id === cu.uid) throw new Error("Kendi hesabını banlayamazsın.");
        const bans = raw("bans", {});
        bans[id] = {
          reason: String(reason || "").slice(0, 200),
          until: days ? Date.now() + Number(days) * 86400000 : null,
          byUid: cu.uid, byName: cu.name, createdAt: Date.now()
        };
        put("bans", bans);
      },
      async unbanUser(id) {
        const cu = currentUser();
        if (!cu || roleOf(cu.uid) !== "admin") throw new Error("Yönetici yetkisi gerekli.");
        const bans = raw("bans", {}); delete bans[id]; put("bans", bans);
      },
      async listAdmins() {
        return Object.entries(getRoles()).filter(([, r]) => r === "admin").map(([id]) => id);
      },
      async listMods() {
        return Object.entries(getRoles()).filter(([, r]) => r === "mod").map(([id]) => id);
      },
      async setRole(id, role) {
        const cu = currentUser();
        if (!cu || roleOf(cu.uid) !== "admin") throw new Error("Yönetici yetkisi gerekli.");
        if (id === cu.uid) throw new Error("Kendi rolünü değiştiremezsin.");
        if (!["admin", "mod", "member"].includes(role)) throw new Error("Geçersiz rol.");
        const target = getUsers()[id];
        if (!target) throw new Error("Kullanıcı bulunamadı.");
        if (target.guest) throw new Error("Misafir hesaplara rol verilemez.");
        setRoleData(id, role);
      },


      async saveCategory(cat) {
        const cats = raw("categories", []);
        const id = cat.id || uid();
        const i = cats.findIndex(c => c.id === id);
        const row = { id, name: cat.name, desc: cat.desc || "", order: Number(cat.order) || 99 };
        if (i >= 0) cats[i] = row; else cats.push(row);
        put("categories", cats);
        return id;
      },
      async deleteCategory(id) { put("categories", raw("categories", []).filter(c => c.id !== id)); },

      async getPage(slug) { return raw("pages", {})[slug] || null; },
      watchPages(cb) { subs.pages.add(cb); cb(Object.entries(raw("pages", {})).map(([id, p]) => ({ id, ...p }))); return () => subs.pages.delete(cb); },
      async savePage(slug, { title, body }) {
        const pages = raw("pages", {});
        pages[slug] = { id: slug, title, body, updatedAt: Date.now() };
        put("pages", pages);
      },
      async deletePage(slug) { const pages = raw("pages", {}); delete pages[slug]; put("pages", pages); },

      async getConfig() { return raw("config", {}); },
      watchConfig(cb) { subs.config.add(cb); cb(raw("config", {})); return () => subs.config.delete(cb); },
      async saveConfig(c) { put("config", { ...raw("config", {}), ...c }); },

      watchNews(cb) { subs.news.add(cb); cb(getNews()); return () => subs.news.delete(cb); },
      async saveNews(id, { title, category, cover, excerpt, body, authorName }) {
        const news = raw("news", {});
        const auth = currentUser();
        const now = Date.now();
        const key = id || uid();
        const prev = news[key] || {};
        news[key] = {
          id: key, title, category: category || "", cover: cover || "", excerpt: excerpt || "", body: body || "",
          authorUid: (auth && auth.uid) || prev.authorUid || "demo-yonetim",
          authorName: authorName || (auth && auth.name) || prev.authorName || "DonanımAvcısı",
          createdAt: prev.createdAt || now, updatedAt: now
        };
        put("news", news);
        return key;
      },
      async deleteNews(id) { const news = raw("news", {}); delete news[id]; put("news", news); }
    };
  }

  /* ==================== FIREBASE ==================== */
  async function firebaseBackend(cfg) {
    const A = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const Auth = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const F = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");

    const app = A.initializeApp(cfg);
    const auth = Auth.getAuth(app);
    const db = F.getFirestore(app);

    const ms = v => v && typeof v.toMillis === "function" ? v.toMillis() : (v || null);
    const mapTopic = d => { const x = d.data(); return { id: d.id, ...x, createdAt: ms(x.createdAt), lastReplyAt: ms(x.lastReplyAt) }; };
    const mapReply = d => { const x = d.data(); return { id: d.id, ...x, createdAt: ms(x.createdAt) }; };
    const mapUser = d => { const x = d.data(); return { ...x, id: d.id, uid: x.uid || d.id, createdAt: ms(x.createdAt), updatedAt: ms(x.updatedAt) }; };
    const mapCps = d => { const x = d.data(); return { ...x, uid: d.id, score: Number(x.score) || 0, cps: Number(x.cps) || 0, updatedAt: ms(x.updatedAt) }; };
    let dataError = "";
    let resolveAuthReady;
    const authReady = new Promise(res => { resolveAuthReady = res; });
    Auth.onAuthStateChanged(auth, () => resolveAuthReady());

    const bump = (id, field, n) => {
      if (!id) return;
      F.updateDoc(F.doc(db, "users", id), { [field]: F.increment(n), updatedAt: F.serverTimestamp() })
        .catch(e => console.warn("Sayaç güncellenemedi:", e.code || e.message));
    };

    async function ensureProfile() {
      const u = auth.currentUser;
      if (!u) return;
      try {
        const ref = F.doc(db, "users", u.uid);
        if ((await F.getDoc(ref)).exists()) return;
        let name = u.displayName || (u.isAnonymous ? localStorage.getItem("da.nickname") : "") || (u.email || "").split("@")[0] || "Üye";
        name = String(name).trim().slice(0, 40);
        if (name.length < 2) name = "Üye";
        await F.setDoc(ref, {
          uid: u.uid, name, bio: "", avatar: "", banner: "", location: "", website: "", signature: "",
          guest: !!u.isAnonymous, createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(),
          topicCount: 0, replyCount: 0
        });
      } catch (e) {
        dataError = e.code || e.message || "profil oluşturulamadı";
        console.warn("Profil oluşturulamadı:", dataError);
      }
    }

    const authUser = () => {
      const u = auth.currentUser;
      if (!u) return null;
      const guest = !!u.isAnonymous;
      const name = u.displayName || (guest ? localStorage.getItem("da.nickname") : "") || (u.email || "").split("@")[0] || "Misafir";
      return { uid: u.uid, name, email: u.email || "", guest };
    };

    // Eski sürüm rekorları kök cps/{uid} altında tutuyordu; tablolara dahil et.
    let legacyCpsCache = null;
    async function legacyCpsRows() {
      if (legacyCpsCache) return legacyCpsCache;
      try {
        const snap = await F.getDocs(F.collection(db, "cps"));
        legacyCpsCache = snap.docs
          .filter(d => typeof (d.data() || {}).score === "number")
          .map(d => {
            const sec = cpsDuration(d.data().duration);
            const row = mapCps(d);
            return { ...row, name: row.name || "Üye", duration: sec, cps: row.cps || Math.round((row.score / sec) * 10) / 10 };
          });
        return legacyCpsCache;
      } catch (e) {
        console.warn("Eski CPS kayıtları okunamadı:", e.code || e.message);
        return [];
      }
    }
    const mergeCps = (primary, extra) => {
      const map = new Map();
      [...primary, ...extra].forEach(r => {
        if (!r || !r.uid) return;
        const cur = map.get(r.uid);
        if (!cur || (Number(r.score) || 0) > (Number(cur.score) || 0)) map.set(r.uid, r);
      });
      return [...map.values()].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
    };

    return {
      mode: "firebase",
      async isAdmin() {
        if (!auth.currentUser) return false;
        try { const d = await F.getDoc(F.doc(db, "admins", auth.currentUser.uid)); return d.exists(); } catch { return false; }
      },
      onAuth(cb) {
        return Auth.onAuthStateChanged(auth, async () => {
          if (auth.currentUser) await ensureProfile();
          cb(authUser());
        });
      },
      async login(email, pw) { await Auth.signInWithEmailAndPassword(auth, email, pw); return authUser(); },
      async register(name, email, pw) {
        const clean = String(name || "").trim().slice(0, 40);
        if (clean.length < 2) throw new Error("Görünen ad en az 2 karakter olmalı.");
        const cred = await Auth.createUserWithEmailAndPassword(auth, email, pw);
        await Auth.updateProfile(cred.user, { displayName: clean });
        await ensureProfile();
        // onAuthStateChanged ile profil oluşturma yarışına karşı adı kesinleştir.
        try { await F.setDoc(F.doc(db, "users", cred.user.uid), { name: clean, updatedAt: F.serverTimestamp() }, { merge: true }); } catch (e) { console.warn("Kayıt adı yazılamadı:", e.code || e.message); }
        return authUser();
      },
      async guest(name) {
        localStorage.setItem("da.nickname", name);
        await Auth.signInAnonymously(auth);
        try { await Auth.updateProfile(auth.currentUser, { displayName: name }); } catch {}
        return authUser();
      },
      async logout() { await Auth.signOut(auth); },

      watchCategories(cb, onErr) {
        return F.onSnapshot(F.query(F.collection(db, "categories"), F.orderBy("order", "asc")),
          snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
          err => { dataError = err && (err.code || err.message) || "categories-read-failed"; console.error("kategoriler:", err); if (onErr) onErr(err); });
      },
      watchTopics(cb, onErr) {
        return F.onSnapshot(F.query(F.collection(db, "topics"), F.orderBy("lastReplyAt", "desc"), F.limit(300)),
          snap => cb(snap.docs.map(mapTopic)),
          err => { dataError = err && (err.code || err.message) || "topics-read-failed"; console.error("konular:", err); if (onErr) onErr(err); });
      },
      watchReplies(topicId, cb, onErr) {
        return F.onSnapshot(F.query(F.collection(db, "topics", topicId, "replies"), F.orderBy("createdAt", "asc")),
          snap => cb(snap.docs.map(mapReply)),
          err => { dataError = err && (err.code || err.message) || "replies-read-failed"; console.error("yanıtlar:", err); if (onErr) onErr(err); });
      },

      async getTopic(id) {
        const d = await F.getDoc(F.doc(db, "topics", id));
        return d.exists() ? mapTopic(d) : null;
      },
      async createTopic({ catId, title, body, format }) {
        const u = authUser(); if (!u) throw new Error("Yazmak için giriş yapmalısın.");
        const ref = await F.addDoc(F.collection(db, "topics"), {
          catId, title, body, format: format === "markdown" ? "markdown" : "plain",
          authorUid: u.uid, authorName: u.name, guest: !!u.guest,
          createdAt: F.serverTimestamp(), lastReplyAt: F.serverTimestamp(), replyCount: 0
        });
        bump(u.uid, "topicCount", 1);
        return ref.id;
      },
      async createReply(topicId, body) {
        const u = authUser(); if (!u) throw new Error("Yanıtlamak için giriş yapmalısın.");
        await F.addDoc(F.collection(db, "topics", topicId, "replies"), {
          body, format: "plain", authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: F.serverTimestamp()
        });
        try { await F.updateDoc(F.doc(db, "topics", topicId), { replyCount: F.increment(1), lastReplyAt: F.serverTimestamp() }); }
        catch (e) { console.warn("Yanıt sayacı güncellenemedi:", e.code || e.message); }
        bump(u.uid, "replyCount", 1);
      },
      async deleteTopic(topicId) {
        let authorUid = "";
        try {
          const td = await F.getDoc(F.doc(db, "topics", topicId));
          if (td.exists()) authorUid = td.data().authorUid || "";
        } catch {}
        const rs = await F.getDocs(F.collection(db, "topics", topicId, "replies"));
        let batch = F.writeBatch(db), n = 0;
        for (const r of rs.docs) {
          batch.delete(r.ref); n++;
          if (n >= 450) { await batch.commit(); batch = F.writeBatch(db); n = 0; }
        }
        batch.delete(F.doc(db, "topics", topicId));
        await batch.commit();
        bump(authorUid, "topicCount", -1);
      },
      async deleteReply(topicId, replyId) {
        let authorUid = "";
        try {
          const rd = await F.getDoc(F.doc(db, "topics", topicId, "replies", replyId));
          if (rd.exists()) authorUid = rd.data().authorUid || "";
        } catch {}
        await F.deleteDoc(F.doc(db, "topics", topicId, "replies", replyId));
        try { await F.updateDoc(F.doc(db, "topics", topicId), { replyCount: F.increment(-1) }); } catch {}
        bump(authorUid, "replyCount", -1);
      },
      async setTopicFlags(id, patch) {
        const data = {};
        if (patch.pinned != null) data.pinned = !!patch.pinned;
        if (patch.locked != null) data.locked = !!patch.locked;
        if (!Object.keys(data).length) return;
        await F.updateDoc(F.doc(db, "topics", id), data);
      },

      async getProfile(id) {
        await authReady;
        try {
          const d = await F.getDoc(F.doc(db, "users", id));
          dataError = "";
          return d.exists() ? mapUser(d) : null;
        }
        catch (e) { dataError = e.code || e.message || "okunamadı"; return null; }
      },
      async getProfiles(ids) {
        await authReady;
        const out = {}, list = [...new Set((ids || []).filter(Boolean))];
        for (let i = 0; i < list.length; i += 10) {
          const chunk = list.slice(i, i + 10);
          if (!chunk.length) continue;
          try {
            const snap = await F.getDocs(F.query(F.collection(db, "users"), F.where(F.documentId(), "in", chunk)));
            snap.docs.forEach(d => { out[d.id] = mapUser(d); });
            dataError = "";
          } catch (e) { dataError = e.code || e.message || "okunamadı"; console.warn("Profiller okunamadı:", dataError); }
        }
        return out;
      },
      async saveProfile(patch) {
        const u = auth.currentUser;
        if (!u) throw new Error("Giriş yapmalısın.");
        const lim = { name: 40, bio: 400, avatar: 80000, banner: 450000, location: 60, website: 200, signature: 300 };
        const data = {};
        for (const k of Object.keys(lim)) {
          if (patch[k] == null) continue;
          if (k === "avatar" || k === "banner") {
            const v = String(patch[k]);
            if (v.length > lim[k]) throw new Error(k === "avatar" ? "Avatar görseli çok büyük." : "Banner görseli çok büyük.");
            data[k] = v;
          } else data[k] = String(patch[k]).trim().slice(0, lim[k]);
        }
        if (!data.name || data.name.length < 2) throw new Error("Görünen ad en az 2 karakter olmalı.");
        data.updatedAt = F.serverTimestamp();
        await F.setDoc(F.doc(db, "users", u.uid), data, { merge: true });
        try { await Auth.updateProfile(u, { displayName: data.name }); } catch {}
        return { id: u.uid, uid: u.uid, ...data };
      },
      async listUsers() {
        await authReady;
        try {
          const snap = await F.getDocs(F.query(F.collection(db, "users"), F.limit(500)));
          dataError = "";
          return snap.docs.map(mapUser).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        } catch (e) { dataError = e.code || e.message || "okunamadı"; console.warn("Üyeler okunamadı:", dataError); return []; }
      },
      async countUsers() {
        await authReady;
        try {
          const snap = await F.getCountFromServer(F.collection(db, "users"));
          dataError = "";
          return snap.data().count;
        } catch (e) { dataError = e.code || e.message || "okunamadı"; console.warn("Üye sayısı okunamadı:", dataError); return 0; }
      },
      async recountActivity() {
        await authReady;
        if (!auth.currentUser) throw new Error("Giriş yapmalısın.");
        const adminDoc = await F.getDoc(F.doc(db, "admins", auth.currentUser.uid));
        if (!adminDoc.exists()) throw new Error("Yönetici yetkisi gerekli.");
        const usersSnap = await F.getDocs(F.query(F.collection(db, "users"), F.limit(500)));
        const counts = new Map();
        usersSnap.docs.forEach(d => counts.set(d.id, { topicCount: 0, replyCount: 0 }));
        const topicsSnap = await F.getDocs(F.collection(db, "topics"));
        const topicPatch = [];
        for (const doc of topicsSnap.docs) {
          const t = doc.data();
          if (t.authorUid && counts.has(t.authorUid)) counts.get(t.authorUid).topicCount++;
          const rs = await F.getDocs(F.collection(db, "topics", doc.id, "replies"));
          rs.docs.forEach(r => {
            const a = r.data().authorUid;
            if (a && counts.has(a)) counts.get(a).replyCount++;
          });
          if ((Number(t.replyCount) || 0) !== rs.size) topicPatch.push([doc.ref, rs.size]);
        }
        let batch = F.writeBatch(db), ops = 0, updated = 0;
        const flush = async () => { if (ops) { await batch.commit(); batch = F.writeBatch(db); ops = 0; } };
        for (const [ref, n] of topicPatch) { batch.update(ref, { replyCount: n }); ops++; if (ops >= 400) await flush(); }
        for (const d of usersSnap.docs) {
          const c = counts.get(d.id) || { topicCount: 0, replyCount: 0 };
          const old = d.data();
          if ((Number(old.topicCount) || 0) === c.topicCount && (Number(old.replyCount) || 0) === c.replyCount) continue;
          batch.update(d.ref, { topicCount: c.topicCount, replyCount: c.replyCount, updatedAt: F.serverTimestamp() });
          ops++; updated++;
          if (ops >= 400) await flush();
        }
        await flush();
        return { users: counts.size, topics: topicsSnap.size, updated };
      },
      async listCps(duration = 5) {
        await authReady;
        const sec = cpsDuration(duration);
        let rows = [];
        try {
          const snap = await F.getDocs(F.query(F.collection(db, "cps", String(sec), "scores"), F.orderBy("score", "desc"), F.limit(50)));
          rows = snap.docs.map(d => ({ ...mapCps(d), duration: sec }));
        } catch (e) { console.warn("CPS tablosu okunamadı:", e.code || e.message); }
        const legacy = (await legacyCpsRows()).filter(r => r.duration === sec);
        return mergeCps(rows, legacy).slice(0, 50);
      },
      async getCpsChampion(duration = 5) {
        await authReady;
        const sec = cpsDuration(duration);
        let rows = [];
        try {
          const snap = await F.getDocs(F.query(F.collection(db, "cps", String(sec), "scores"), F.orderBy("score", "desc"), F.limit(1)));
          rows = snap.docs.map(d => ({ ...mapCps(d), duration: sec }));
        } catch (e) { console.warn("CPS şampiyonu okunamadı:", e.code || e.message); }
        const legacy = (await legacyCpsRows()).filter(r => r.duration === sec);
        return mergeCps(rows, legacy)[0] || null;
      },
      async saveCps(score, duration = 5) {
        await authReady;
        const u = authUser();
        if (!u) throw new Error("Rekor kaydetmek için giriş yapmalısın.");
        const sec = cpsDuration(duration);
        const n = Math.max(0, Math.min(sec * 30, Math.floor(Number(score) || 0)));
        const ref = F.doc(db, "cps", String(sec), "scores", u.uid);
        const old = await F.getDoc(ref);
        if (old.exists() && (Number(old.data().score) || 0) >= n) {
          return { saved: false, best: Number(old.data().score) || 0 };
        }
        await F.setDoc(ref, {
          uid: u.uid, name: String(u.name || "Üye").trim().slice(0, 40) || "Üye", score: n, duration: sec,
          cps: Math.round((n / sec) * 10) / 10, updatedAt: F.serverTimestamp()
        }, { merge: true });
        return { saved: true, best: n };
      },
      getDataError: () => dataError,
      async diagnose() {
        await authReady;
        const checks = [];
        const run = async (name, fn) => {
          try { await fn(); checks.push({ name, ok: true }); }
          catch (e) { checks.push({ name, ok: false, error: (e && (e.code || e.message)) || "hata" }); }
        };
        await run("config/site okuma", () => F.getDoc(F.doc(db, "config", "site")));
        await run("news okuma", () => F.getDocs(F.query(F.collection(db, "news"), F.limit(1))));
        await run("users liste", () => F.getDocs(F.query(F.collection(db, "users"), F.limit(1))));
        await run("categories okuma", () => F.getDocs(F.query(F.collection(db, "categories"), F.limit(1))));
        await run("pages okuma", () => F.getDocs(F.query(F.collection(db, "pages"), F.limit(1))));
        const u = auth.currentUser;
        if (u) {
          await run("admins kaydın", () => F.getDoc(F.doc(db, "admins", u.uid)));
          const own = await F.getDoc(F.doc(db, "users", u.uid)).catch(() => null);
          if (own) await run("users kendi profilini güncelleme", () =>
            F.setDoc(F.doc(db, "users", u.uid), { updatedAt: F.serverTimestamp() }, { merge: true }));
        }
        return checks;
      },
      async getUserTopics(id) {
        try {
          const snap = await F.getDocs(F.query(F.collection(db, "topics"), F.where("authorUid", "==", id), F.limit(40)));
          return snap.docs.map(mapTopic).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        } catch { return []; }
      },
      async getBan(id) {
        await authReady;
        try {
          const d = await F.getDoc(F.doc(db, "bans", id));
          if (!d.exists()) return null;
          return { id, uid: id, ...d.data(), until: ms(d.data().until), createdAt: ms(d.data().createdAt) };
        } catch { return null; }
      },
      async listBans() {
        try {
          const snap = await F.getDocs(F.collection(db, "bans"));
          return snap.docs.map(d => ({ id: d.id, uid: d.id, ...d.data(), until: ms(d.data().until), createdAt: ms(d.data().createdAt) }));
        } catch (e) { console.warn("Banlar okunamadı:", e.code || e.message); return []; }
      },
      async banUser(id, { reason, days } = {}) {
        const u = authUser();
        if (!u) throw new Error("Giriş yapmalısın.");
        if (id === u.uid) throw new Error("Kendi hesabını banlayamazsın.");
        await F.setDoc(F.doc(db, "bans", id), {
          reason: String(reason || "").trim().slice(0, 200),
          until: days ? F.Timestamp.fromMillis(Date.now() + Number(days) * 86400000) : null,
          byUid: u.uid, byName: u.name, createdAt: F.serverTimestamp()
        });
      },
      async unbanUser(id) { await F.deleteDoc(F.doc(db, "bans", id)); },
      async listAdmins() {
        try { const snap = await F.getDocs(F.collection(db, "admins")); return snap.docs.map(d => d.id); }
        catch { return []; }
      },
      async listMods() {
        try { const snap = await F.getDocs(F.collection(db, "mods")); return snap.docs.map(d => d.id); }
        catch { return []; }
      },
      async setRole(id, role) {
        const u = auth.currentUser;
        if (!u) throw new Error("Giriş yapmalısın.");
        if (id === u.uid) throw new Error("Kendi rolünü değiştiremezsin.");
        if (!["admin", "mod", "member"].includes(role)) throw new Error("Geçersiz rol.");
        const target = await F.getDoc(F.doc(db, "users", id));
        if (target.exists() && target.data().guest) throw new Error("Misafir hesaplara rol verilemez.");
        const batch = F.writeBatch(db);
        const aRef = F.doc(db, "admins", id), mRef = F.doc(db, "mods", id);
        if (role === "admin") {
          batch.set(aRef, { createdAt: F.serverTimestamp() }, { merge: true });
          batch.delete(mRef);
        } else if (role === "mod") {
          batch.delete(aRef);
          batch.set(mRef, { createdAt: F.serverTimestamp() }, { merge: true });
        } else {
          batch.delete(aRef);
          batch.delete(mRef);
        }
        await batch.commit();
      },
      async saveCategory(cat) {
        const id = cat.id || F.doc(F.collection(db, "categories")).id;
        await F.setDoc(F.doc(db, "categories", id), { name: cat.name, desc: cat.desc || "", order: Number(cat.order) || 99 }, { merge: true });
        return id;
      },
      async deleteCategory(id) { await F.deleteDoc(F.doc(db, "categories", id)); },

      async getPage(slug) {
        const d = await F.getDoc(F.doc(db, "pages", slug));
        return d.exists() ? { id: d.id, ...d.data(), updatedAt: ms(d.data().updatedAt) } : null;
      },
      watchPages(cb) {
        return F.onSnapshot(F.collection(db, "pages"),
          snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data(), updatedAt: ms(d.data().updatedAt) }))),
          err => console.error("sayfalar:", err));
      },
      async savePage(slug, { title, body }) {
        await F.setDoc(F.doc(db, "pages", slug), { title, body, updatedAt: F.serverTimestamp() }, { merge: true });
      },
      async deletePage(slug) { await F.deleteDoc(F.doc(db, "pages", slug)); },

      async getConfig() {
        const d = await F.getDoc(F.doc(db, "config", "site"));
        return d.exists() ? d.data() : {};
      },
      watchConfig(cb, onErr) {
        return F.onSnapshot(F.doc(db, "config", "site"), d => cb(d.exists() ? d.data() : {}),
          err => { dataError = err && (err.code || err.message) || "config-read-failed"; console.error("ayarlar:", err); if (onErr) onErr(err); });
      },
      async saveConfig(c) { await F.setDoc(F.doc(db, "config", "site"), c, { merge: true }); },

      watchNews(cb, onErr) {
        const q = F.query(F.collection(db, "news"), F.orderBy("createdAt", "desc"));
        return F.onSnapshot(q, snap => cb(snap.docs.map(d => {
          const x = d.data();
          return { ...x, id: d.id, createdAt: ms(x.createdAt), updatedAt: ms(x.updatedAt) };
        })), err => {
          dataError = err && (err.code || err.message) || "news-read-failed";
          console.error("haberler:", err);
          if (onErr) onErr(err);
        });
      },
      async saveNews(id, { title, category, cover, excerpt, body, authorName }) {
        const u = auth.currentUser;
        const data = {
          title, category: category || "", cover: cover || "", excerpt: excerpt || "", body: body || "",
          authorUid: u ? u.uid : "", authorName: authorName || "", updatedAt: F.serverTimestamp()
        };
        if (id) { await F.updateDoc(F.doc(db, "news", id), data); return id; }
        data.createdAt = F.serverTimestamp();
        const ref = await F.addDoc(F.collection(db, "news"), data);
        return ref.id;
      },
      async deleteNews(id) { await F.deleteDoc(F.doc(db, "news", id)); }
    };
  }

  async function createBackend() {
    const cfg = await loadConfig();
    if (configured(cfg)) {
      try { return await firebaseBackend(cfg); }
      catch (e) {
        console.error("Firebase başlatılamadı, demo moda geçildi:", e);
        const b = demoBackend();
        b.initError = authErrMsg(e);
        return b;
      }
    }
    const b = demoBackend();
    if (cfg && (cfg.apiKey || cfg.projectId || cfg.appId)) b.configIncomplete = true;
    return b;
  }

  window.DA = {
    helpers: { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, uid, httpUrl, imgSrc, authErrMsg },
    defaults: { categories: DEFAULT_CATEGORIES, pages: DEFAULT_PAGE, welcome: DEFAULT_WELCOME, site: DEFAULT_SITE },
    loadConfig, configured, createBackend
  };
})();
