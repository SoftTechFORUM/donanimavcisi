/* DonanımAvcısı — ortak yardımcılar ve forum veri katmanı.
   Firebase yapılandırılmışsa Firestore + Auth, değilse tarayıcı-içi demo depolama kullanılır. */
(function () {
  "use strict";

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const mdToHtml = src => {
    const raw = window.marked ? marked.parse(String(src || "")) : esc(src || "");
    return window.DOMPurify ? DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } }) : raw;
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
  const uid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);

  const CONFIG_URL = "firebase-config.json";
  async function loadConfig() {
    try { return await (await fetch(CONFIG_URL, { cache: "no-store" })).json(); } catch { return null; }
  }
  const configured = cfg => !!(cfg && cfg.apiKey && cfg.projectId && cfg.appId);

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
    description: "Donanım, yazılım ve teknoloji üzerine herkesin konu açabildiği topluluk forumu."
  };

  /* ==================== DEMO (Firebase yoksa) ==================== */
  function demoBackend() {
    const KEY = "da.";
    const raw = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
    const put = (k, v) => { localStorage.setItem(KEY + k, JSON.stringify(v)); notify(); };
    const del = k => { localStorage.removeItem(KEY + k); notify(); };

    const subs = { categories: new Set(), topics: new Set(), replies: new Map(), pages: new Set(), config: new Set(), auth: new Set() };

    function notify() {
      subs.categories.forEach(cb => cb(getCats()));
      subs.topics.forEach(cb => cb(getTopics()));
      subs.replies.forEach((set, id) => set.forEach(cb => cb(getReplies(id))));
      subs.pages.forEach(cb => cb(Object.values(raw("pages", {})).map(p => ({ ...p }))));
      subs.config.forEach(cb => cb(raw("config", {})));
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

    const getCats = () => raw("categories", []).slice().sort((a, b) => a.order - b.order);
    const getTopics = () => raw("topics", []).slice().sort((a, b) => (b.lastReplyAt || 0) - (a.lastReplyAt || 0));
    const getReplies = id => raw("replies." + id, []).slice().sort((a, b) => a.createdAt - b.createdAt);
    const currentUser = () => raw("auth", null);

    return {
      mode: "demo",
      async isAdmin() { const u = currentUser(); return !!(u && u.isAdmin); },
      onAuth(cb) { subs.auth.add(cb); cb(currentUser()); return () => subs.auth.delete(cb); },
      async login(email) {
        const u = { uid: "uy-" + uid(), name: String(email || "").split("@")[0] || "Üye", email, guest: false, isAdmin: true };
        put("auth", u); return u;
      },
      async register(name, email) {
        const u = { uid: "uy-" + uid(), name, email, guest: false, isAdmin: true };
        put("auth", u); return u;
      },
      async guest(name) {
        const u = { uid: "ms-" + uid(), name, guest: true, isAdmin: false };
        put("auth", u); return u;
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
      async createTopic({ catId, title, body }) {
        const u = currentUser();
        if (!u) throw new Error("Yazmak için giriş yapmalısın.");
        const t = { id: uid(), catId, title, body, authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: Date.now(), lastReplyAt: Date.now(), replyCount: 0 };
        put("topics", [...raw("topics", []), t]);
        return t.id;
      },
      async createReply(topicId, body) {
        const u = currentUser();
        if (!u) throw new Error("Yanıtlamak için giriş yapmalısın.");
        const topics = raw("topics", []);
        const t = topics.find(x => x.id === topicId);
        if (!t) throw new Error("Konu bulunamadı.");
        const r = { id: uid(), body, authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: Date.now() };
        put("replies." + topicId, [...raw("replies." + topicId, []), r]);
        t.replyCount = (t.replyCount || 0) + 1;
        t.lastReplyAt = Date.now();
        put("topics", topics);
      },
      async deleteTopic(topicId) {
        del("replies." + topicId);
        put("topics", raw("topics", []).filter(t => t.id !== topicId));
      },
      async deleteReply(topicId, replyId) {
        put("replies." + topicId, raw("replies." + topicId, []).filter(r => r.id !== replyId));
        const topics = raw("topics", []);
        const t = topics.find(x => x.id === topicId);
        if (t) { t.replyCount = Math.max(0, (t.replyCount || 1) - 1); put("topics", topics); }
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
      async saveConfig(c) { put("config", { ...raw("config", {}), ...c }); }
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

    const authUser = () => {
      const u = auth.currentUser;
      if (!u) return null;
      const guest = !!u.isAnonymous;
      const name = u.displayName || (guest ? localStorage.getItem("da.nickname") : "") || (u.email || "").split("@")[0] || "Misafir";
      return { uid: u.uid, name, email: u.email || "", guest };
    };

    return {
      mode: "firebase",
      async isAdmin() {
        if (!auth.currentUser) return false;
        try { const d = await F.getDoc(F.doc(db, "admins", auth.currentUser.uid)); return d.exists(); } catch { return false; }
      },
      onAuth(cb) { return Auth.onAuthStateChanged(auth, () => cb(authUser())); },
      async login(email, pw) { await Auth.signInWithEmailAndPassword(auth, email, pw); return authUser(); },
      async register(name, email, pw) {
        const cred = await Auth.createUserWithEmailAndPassword(auth, email, pw);
        await Auth.updateProfile(cred.user, { displayName: name });
        return authUser();
      },
      async guest(name) {
        localStorage.setItem("da.nickname", name);
        await Auth.signInAnonymously(auth);
        try { await Auth.updateProfile(auth.currentUser, { displayName: name }); } catch {}
        return authUser();
      },
      async logout() { await Auth.signOut(auth); },

      watchCategories(cb) {
        return F.onSnapshot(F.query(F.collection(db, "categories"), F.orderBy("order", "asc")),
          snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
          err => console.error("kategoriler:", err));
      },
      watchTopics(cb) {
        return F.onSnapshot(F.query(F.collection(db, "topics"), F.orderBy("lastReplyAt", "desc"), F.limit(300)),
          snap => cb(snap.docs.map(mapTopic)),
          err => console.error("konular:", err));
      },
      watchReplies(topicId, cb) {
        return F.onSnapshot(F.query(F.collection(db, "topics", topicId, "replies"), F.orderBy("createdAt", "asc")),
          snap => cb(snap.docs.map(mapReply)),
          err => console.error("yanıtlar:", err));
      },

      async getTopic(id) {
        const d = await F.getDoc(F.doc(db, "topics", id));
        return d.exists() ? mapTopic(d) : null;
      },
      async createTopic({ catId, title, body }) {
        const u = authUser(); if (!u) throw new Error("Yazmak için giriş yapmalısın.");
        const ref = await F.addDoc(F.collection(db, "topics"), {
          catId, title, body, authorUid: u.uid, authorName: u.name, guest: !!u.guest,
          createdAt: F.serverTimestamp(), lastReplyAt: F.serverTimestamp(), replyCount: 0
        });
        return ref.id;
      },
      async createReply(topicId, body) {
        const u = authUser(); if (!u) throw new Error("Yanıtlamak için giriş yapmalısın.");
        await F.addDoc(F.collection(db, "topics", topicId, "replies"), {
          body, authorUid: u.uid, authorName: u.name, guest: !!u.guest, createdAt: F.serverTimestamp()
        });
        await F.updateDoc(F.doc(db, "topics", topicId), { replyCount: F.increment(1), lastReplyAt: F.serverTimestamp() });
      },
      async deleteTopic(topicId) {
        const rs = await F.getDocs(F.collection(db, "topics", topicId, "replies"));
        let batch = F.writeBatch(db), n = 0;
        for (const r of rs.docs) {
          batch.delete(r.ref); n++;
          if (n >= 450) { await batch.commit(); batch = F.writeBatch(db); n = 0; }
        }
        batch.delete(F.doc(db, "topics", topicId));
        await batch.commit();
      },
      async deleteReply(topicId, replyId) {
        await F.deleteDoc(F.doc(db, "topics", topicId, "replies", replyId));
        try { await F.updateDoc(F.doc(db, "topics", topicId), { replyCount: F.increment(-1) }); } catch {}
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
      watchConfig(cb) {
        return F.onSnapshot(F.doc(db, "config", "site"), d => cb(d.exists() ? d.data() : {}), err => console.error("ayarlar:", err));
      },
      async saveConfig(c) { await F.setDoc(F.doc(db, "config", "site"), c, { merge: true }); }
    };
  }

  async function createBackend() {
    const cfg = await loadConfig();
    if (configured(cfg)) {
      try { return await firebaseBackend(cfg); }
      catch (e) { console.error("Firebase başlatılamadı, demo moda geçildi:", e); }
    }
    return demoBackend();
  }

  window.DA = {
    helpers: { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, uid },
    defaults: { categories: DEFAULT_CATEGORIES, pages: DEFAULT_PAGE, welcome: DEFAULT_WELCOME, site: DEFAULT_SITE },
    loadConfig, configured, createBackend
  };
})();
