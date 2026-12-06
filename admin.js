"use strict";
/* DonanımAvcısı — yönetim paneli (Firebase Auth + Firestore; demo modda tarayıcı) */
const { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, imgSrc } = DA.helpers;

// Mobilde uzun basma menüsünü engelle; masaüstünde sağ tık çalışmaya devam etsin.
const coarsePointer = () => !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
document.addEventListener("contextmenu", (e) => {
  if (!coarsePointer()) return;
  if (e.target.closest("input, textarea, [contenteditable='true']")) return;
  e.preventDefault();
});
document.addEventListener("dragstart", (e) => {
  if (e.target.closest("a, img")) e.preventDefault();
});

const view = document.getElementById("view");
const userbox = document.getElementById("userbox");
const modePill = document.getElementById("modePill");

let backend = null;
let toastTimer = null;

const state = {
  user: null,
  profile: null,
  isAdmin: false,
  mode: "",
  section: "dashboard",
  cats: [],
  topics: [],
  pages: [],
  users: [],
  bans: [],
  admins: [],
  mods: [],
  news: [],
  pageEdit: null,
  newsEdit: null
};

/* ==================== yardımcılar ==================== */
const content = () => document.getElementById("content");
const avatar = (name, url) => {
  const src = imgSrc(url);
  return `<span class="avatar" style="--c:${avatarColor(name)}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${esc(initials(name))}</span>`;
};
const banActive = b => !!b && (!b.until || Number(b.until) > Date.now());
const banOf = uid => state.bans.find(b => b.uid === uid) || null;
const isAdminUid = uid => state.admins.includes(uid);
const isModUid = uid => state.mods.includes(uid);
const roleOfUid = uid => isAdminUid(uid) ? "admin" : isModUid(uid) ? "mod" : "member";
const roleText = role => role === "admin" ? "Yönetici" : role === "mod" ? "Moderatör" : "Üye";
const catName = id => (state.cats.find(c => c.id === id) || {}).name || id || "—";
const slugify = s => String(s || "").toLowerCase()
  .replace(/[çğıöşüâîû]/g, c => ({ "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" }[c]))
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sayfa";

function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.className = "toast show" + (err ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = "toast"; }, 3800);
}

function setModePill() {
  modePill.className = "mode-pill " + (state.mode === "demo" ? "demo" : "live");
  modePill.textContent = state.mode === "demo" ? "Demo modu" : "Firebase bağlı";
  modePill.title = backend && backend.initError ? "Firebase hatası: " + backend.initError : "";
}

function renderUserbox() {
  if (!state.user) { userbox.innerHTML = ""; return; }
  const p = state.profile || {};
  const name = p.name || state.user.name;
  const role = state.isAdmin ? "Yönetici" : "Üye";
  userbox.innerHTML = `<a class="userchip" href="forum.html#/uye/${encodeURIComponent(state.user.uid)}" target="_blank" rel="noopener" title="Profilim">${avatar(name, p.avatar)}<span><b>${esc(name)}</b><small>${role}</small></span></a><button class="btn ghost sm" id="adminLogout">Çıkış</button>`;
  document.getElementById("adminLogout").onclick = async () => { try { await backend.logout(); toast("Çıkış yapıldı."); } catch (e) { toast(e.message, true); } };
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Kopyalandı."); }
  catch { toast("Kopyalanamadı; metni elle seçebilirsin.", true); }
}

/* ==================== başlangıç ==================== */
async function boot() {
  view.innerHTML = `<p class="skeleton">Panel yükleniyor…</p>`;
  try { backend = await DA.createBackend(); }
  catch (e) { view.innerHTML = `<section class="login-card"><h1>Bağlantı kurulamadı</h1><p class="lead">${esc(e.message)}</p></section>`; return; }

  state.mode = backend.mode;
  setModePill();

  backend.watchCategories(l => { state.cats = l || []; refreshIfAdmin(); });
  backend.watchTopics(l => { state.topics = l || []; refreshIfAdmin(); });
  backend.watchPages(l => { state.pages = l || []; refreshIfAdmin(); });
  if (backend.watchNews) backend.watchNews(l => { state.news = l || []; refreshIfAdmin(); });

  backend.onAuth(async u => {
    state.user = u;
    state.profile = null;
    state.isAdmin = false;
    renderUserbox();
    if (u) {
      try { state.profile = await backend.getProfile(u.uid); } catch {}
      try { state.isAdmin = await backend.isAdmin(); } catch {}
    }
    renderUserbox();
    if (u && state.isAdmin) {
      if (location.hash === "#news") state.section = "news";
      state.section = state.section || "dashboard";
      renderShell();
      loadMembers();
    } else if (u) {
      renderDenied();
    } else {
      renderLogin();
    }
  });
}

async function fetchMembers() {
  const [users, bans, admins, mods] = await Promise.all([
    backend.listUsers().catch(() => []),
    backend.listBans().catch(() => []),
    backend.listAdmins().catch(() => []),
    backend.listMods().catch(() => [])
  ]);
  state.users = users || [];
  state.bans = bans || [];
  state.admins = admins || [];
  state.mods = mods || [];
}

async function loadMembers() {
  await fetchMembers();
  if (state.isAdmin && state.section === "dashboard" && content()) renderDashboard();
}

function refreshIfAdmin() {
  if (!state.isAdmin) return;
  if (!content()) { renderShell(); return; }
  const sec = state.section;
  if (sec === "settings" || sec === "import" || sec === "cats" || sec === "users") return;
  if (sec === "pages" && state.pageEdit) return;
  if (sec === "news" && state.newsEdit) return;
  renderSection();
}

/* ==================== giriş / yetkisiz ==================== */
function renderLogin() {
  view.innerHTML = `<section class="login-card">
    <img class="login-logo" src="images/logo.png" alt="DonanımAvcısı">
    <h1>Yönetim paneli</h1>
    <p class="lead">Firebase hesabınla giriş yap; forumu, kategorileri, sayfaları ve ayarları buradan yönet.</p>
    <form class="form" id="loginForm">
      <div class="field"><label>E-posta</label><input id="lEmail" type="email" autocomplete="username" placeholder="ornek@mail.com" required></div>
      <div class="field"><label>Şifre</label><input id="lPass" type="password" autocomplete="current-password" placeholder="••••••" required></div>
      <button class="btn primary" type="submit">Giriş yap</button>
      <p class="err" id="loginErr" hidden></p>
    </form>
    ${state.mode === "demo" ? `<button class="btn ghost" style="margin-top:.7rem" id="demoLogin">Demo yönetici olarak gir</button>
      <p style="font-size:.78rem;color:var(--muted2);margin:.5rem 0 0">Demo modu: şifre kontrol edilmez; demo yöneticisi <b>admin@demo.local</b> hesabıdır.</p>` : ""}
    <details class="help"><summary>İlk yönetici nasıl atanır?</summary>
      <ol>
        <li>Sitede e-posta + şifre ile kayıt ol.</li>
        <li>Bu sayfada o hesapla giriş yap; ekran sana <b>UID</b> gösterecek.</li>
        <li>Firestore → <b>admins</b> koleksiyonu → belge kimliği = UID.</li>
        <li>Sayfayı yenile; panel açılır. Bundan sonra roller (Üye / Moderatör / Yönetici) <b>Üyeler</b> bölümünden verilir.</li>
      </ol>
    </details>
  </section>`;

  document.getElementById("loginForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const errBox = document.getElementById("loginErr");
    const btn = ev.target.querySelector('button[type="submit"]');
    errBox.hidden = true;
    btn.disabled = true;
    try {
      await backend.login(document.getElementById("lEmail").value.trim(), document.getElementById("lPass").value);
    } catch (e) {
      errBox.textContent = DA.helpers.authErrMsg(e);
      errBox.hidden = false;
    } finally { btn.disabled = false; }
  });

  const demoBtn = document.getElementById("demoLogin");
  if (demoBtn) demoBtn.onclick = () => backend.login("admin@demo.local", "demo").catch(e => toast(e.message, true));
}

function renderDenied() {
  const guestNote = state.user.guest
    ? `<p class="lead" style="font-size:.84rem"><b>Misafir hesabı yönetici olamaz.</b> Çıkış yapıp yönetici e-postanla giriş yap.</p>`
    : "";
  view.innerHTML = `<section class="login-card">
    <h1>Yönetici yetkisi yok</h1>
    <p class="lead"><b>${esc(state.user.name)}</b> hesabıyla giriş yaptın ama bu hesap yönetici listesinde değil.</p>
    ${guestNote}
    <div class="kv" style="margin:.6rem 0 .9rem">UID: <span class="uid">${esc(state.user.uid)}</span><button class="btn sm" data-copy-uid="${esc(state.user.uid)}">Kopyala</button></div>
    <p class="lead" style="font-size:.84rem">Firestore → <b>admins</b> koleksiyonu → yeni belge, Document ID alanına yukarıdaki UID'yi yaz. Sonra sayfayı yenile.</p>
    <button class="btn ghost" id="deniedLogout">Çıkış</button>
  </section>`;
  view.querySelectorAll("[data-copy-uid]").forEach(b => b.onclick = () => copyText(b.dataset.copyUid));
  document.getElementById("deniedLogout").onclick = () => backend.logout();
}

/* ==================== iskelet ==================== */
function renderShell() {
  view.innerHTML = `<div class="shell-admin">
    <aside class="side-admin">
      <nav id="sideNav">
        <a href="#" data-sec="dashboard">Genel bakış</a>
        <a href="#" data-sec="news">Haberler</a>
        <a href="#" data-sec="mod">Moderasyon</a>
        <a href="#" data-sec="users">Üyeler</a>
        <a href="#" data-sec="cats">Kategoriler</a>
        <a href="#" data-sec="pages">Sayfalar</a>
        <a href="#" data-sec="settings">Site kurucu</a>
        <a href="#" data-sec="import">İçe aktar</a>
        <a href="#" data-sec="setup">Kurulum</a>
      </nav>
      <div class="side-note">${state.mode === "demo" ? "Demo modu: veriler yalnızca bu tarayıcıda saklanır." : "Firebase Firestore + Auth"}</div>
    </aside>
    <section class="content-admin" id="content"></section>
  </div>`;
  markNav();
  renderSection();
}

function markNav() {
  document.querySelectorAll("#sideNav a").forEach(a => a.classList.toggle("on", a.dataset.sec === state.section));
}

function renderSection() {
  if (!state.isAdmin) return;
  if (!content()) return renderShell();
  markNav();
  try {
    if (state.section === "dashboard") renderDashboard();
    else if (state.section === "news") renderNews();
    else if (state.section === "mod") renderMod();
    else if (state.section === "users") renderUsers();
    else if (state.section === "cats") renderCats();
    else if (state.section === "pages") renderPages();
    else if (state.section === "settings") renderSettings();
    else if (state.section === "import") renderImport();
    else if (state.section === "setup") renderSetup();
  } catch (e) {
    toast(e.message || "Görünüm yüklenemedi.", true);
  }
}

/* ==================== genel bakış ==================== */
function renderDashboard() {
  const totalMsgs = state.topics.reduce((a, t) => a + (t.replyCount || 0), 0);
  const recent = state.topics.slice(0, 5);
  const dataErr = backend.getDataError ? backend.getDataError() : "";
  content().innerHTML = `
    <div class="page-head"><div><h1>Genel bakış</h1>
      <div class="sub">${state.mode === "demo" ? "Demo modu — veriler yalnızca bu tarayıcıda" : "Firebase'e bağlı"}</div></div></div>
    <div class="stat-cards">
      <div class="scard hl"><b>${nfmt(state.topics.length)}</b><span>konu</span></div>
      <div class="scard"><b>${nfmt(totalMsgs)}</b><span>mesaj</span></div>
      <div class="scard"><b>${nfmt(state.users.length)}</b><span>üye</span></div>
      <div class="scard"><b>${nfmt(state.admins.length)}</b><span>yönetici</span></div>
      <div class="scard"><b>${nfmt(state.mods.length)}</b><span>moderatör</span></div>
      <div class="scard"><b>${nfmt(state.bans.filter(banActive).length)}</b><span>aktif ban</span></div>
      <div class="scard"><b>${nfmt(state.cats.length)}</b><span>bölüm</span></div>
      <div class="scard"><b>${nfmt(state.pages.length)}</b><span>sayfa</span></div>
      <div class="scard"><b>${nfmt(state.news.length)}</b><span>haber</span></div>
    </div>
    ${dataErr ? `<div class="admin-card" style="border-color:#f43f5e66">
      <h2 style="color:#ffb3c0">⚠ Veri izni hatası</h2>
      <p class="kv" style="display:block;margin:.2rem 0 .6rem">Firestore isteği reddedildi: <b>${esc(dataErr)}</b>. Profiller ve üyeler bu yüzden görünmüyor olabilir.</p>
      <p class="kv" style="display:block;margin:0">Firebase Console → Firestore → Rules bölümüne <b>firebase-rules.txt</b> içeriğini yapıştırıp <b>Publish</b> et, ardından sayfayı yenile.</p>
    </div>` : ""}
    <div class="admin-card">
      <h2>Hesap</h2>
      <div class="kv">Giriş: <b>${esc(state.user.name)}</b>${state.user.email ? " · " + esc(state.user.email) : ""}
        <span class="uid">${esc(state.user.uid)}</span>
        <button class="btn sm" data-copy-uid="${esc(state.user.uid)}">UID kopyala</button></div>
      <div class="quick" style="margin-top:.8rem">
        <button class="btn sm" data-sec="news">Haberler</button>
        <button class="btn sm" data-sec="mod">Moderasyon</button>
        <button class="btn sm" data-sec="users">Üyeler</button>
        <button class="btn sm" data-sec="pages">Teknoloji sayfası</button>
        <button class="btn sm" data-sec="settings">Site kurucu</button>
      </div>
    </div>
    <div class="admin-card">
      <h2>Başlangıç içeriği</h2>
      <p class="kv" style="margin:0 0 .7rem;display:block">Boş bir forumda varsayılan bölümleri, hoş geldin konusunu ve Teknoloji sayfasını oluşturur. Var olanlara dokunmaz.</p>
      <button class="btn primary" id="seedBtn">Varsayılan içeriği oluştur</button>
    </div>
    <div class="admin-card">
      <h2>Son konular</h2>
      ${recent.map(t => `<div class="arow"><div class="main"><b>${esc(t.title)}</b><small>${esc(catName(t.catId))} · ${esc(t.authorName)} · ${timeAgo(t.lastReplyAt)}</small></div>
        <div class="acts"><a class="btn sm ghost" href="forum.html#/konu/${encodeURIComponent(t.id)}" target="_blank" rel="noopener">Aç</a></div></div>`).join("") || `<p class="mini-empty">Henüz konu yok.</p>`}
    </div>`;
  content().querySelectorAll("[data-copy-uid]").forEach(b => b.onclick = () => copyText(b.dataset.copyUid));
  document.getElementById("seedBtn").onclick = seedDefaults;
}

async function seedDefaults() {
  const btn = document.getElementById("seedBtn");
  btn.disabled = true;
  let created = 0;
  try {
    for (const cat of DA.defaults.categories) {
      if (!state.cats.some(c => c.id === cat.id)) {
        await backend.saveCategory(cat);
        created++;
      }
    }
    const page = await backend.getPage("teknoloji");
    if (!page) {
      await backend.savePage("teknoloji", DA.defaults.pages.teknoloji);
      created++;
    }
    if (!state.topics.length) {
      await backend.createTopic({ catId: "duyurular", title: DA.defaults.welcome.title, body: DA.defaults.welcome.body, format: "markdown" });
      created++;
    }
    toast(created ? created + " öğe oluşturuldu." : "Her şey zaten mevcut.");
  } catch (e) {
    toast("Hata: " + (e.message || "oluşturulamadı"), true);
  } finally { btn.disabled = false; }
}

/* ==================== moderasyon ==================== */
function modRowHtml(t) {
  return `<div class="arow mod-row" data-title="${esc(String(t.title || "").toLowerCase())}" data-cat="${esc(t.catId)}" data-flags="${t.pinned ? "pinned " : ""}${t.locked ? "locked" : ""}${!t.pinned && !t.locked ? "normal" : ""}">
    <div class="main"><b>${t.pinned ? '<span class="badge pin">Sabit</span> ' : ""}${t.locked ? '<span class="badge lock">Kilitli</span> ' : ""}${esc(t.title)}</b>
      <small>${esc(catName(t.catId))} · ${esc(t.authorName)}${t.guest ? " (misafir)" : ""} · ${nfmt(t.replyCount)} yanıt · ${timeAgo(t.lastReplyAt)}</small></div>
    <div class="acts">
      <a class="btn sm ghost" href="forum.html#/konu/${encodeURIComponent(t.id)}" target="_blank" rel="noopener">Aç</a>
      <button class="btn sm" data-pin="${esc(t.id)}" data-on="${t.pinned ? "1" : ""}">${t.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}</button>
      <button class="btn sm" data-lock="${esc(t.id)}" data-on="${t.locked ? "1" : ""}">${t.locked ? "Kilidi aç" : "Kilitle"}</button>
      <button class="btn sm danger" data-del-topic="${esc(t.id)}" data-title="${esc(t.title)}">Sil</button>
    </div></div>`;
}

function renderMod() {
  const list = [...state.topics].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.lastReplyAt || 0) - (a.lastReplyAt || 0));
  content().innerHTML = `
    <div class="page-head"><div><h1>Moderasyon</h1><div class="sub">${nfmt(list.length)} konu</div></div>
      <div class="search users-search"><input id="modSearch" placeholder="Konu ara..." autocomplete="off"></div></div>
    <div class="admin-card">
      <div class="mod-filters">
        <select id="modCat"><option value="">Tüm bölümler</option>${state.cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select>
        <select id="modStatus">
          <option value="">Tüm durumlar</option>
          <option value="pinned">Sabit</option>
          <option value="locked">Kilitli</option>
          <option value="normal">Normal</option>
        </select>
      </div>
      <div id="modRows">${list.map(modRowHtml).join("") || `<p class="mini-empty">Konu yok.</p>`}</div>
    </div>`;

  const search = document.getElementById("modSearch");
  const catSel = document.getElementById("modCat");
  const statusSel = document.getElementById("modStatus");
  const applyFilter = () => {
    const q = search.value.trim().toLowerCase();
    const cat = catSel.value;
    const st = statusSel.value;
    document.querySelectorAll("#modRows .mod-row").forEach(row => {
      let ok = !q || row.dataset.title.includes(q);
      if (cat && row.dataset.cat !== cat) ok = false;
      if (st && !row.dataset.flags.split(" ").includes(st)) ok = false;
      row.hidden = !ok;
    });
  };
  search.addEventListener("input", applyFilter);
  catSel.addEventListener("change", applyFilter);
  statusSel.addEventListener("change", applyFilter);

  content().querySelectorAll("[data-pin]").forEach(b => {
    b.onclick = async () => {
      const on = b.dataset.on === "1";
      b.disabled = true;
      try { await backend.setTopicFlags(b.dataset.pin, { pinned: !on }); toast(on ? "Sabitleme kaldırıldı." : "Konu sabitlendi."); renderMod(); }
      catch (e) { toast(e.message || "Güncellenemedi.", true); b.disabled = false; }
    };
  });
  content().querySelectorAll("[data-lock]").forEach(b => {
    b.onclick = async () => {
      const on = b.dataset.on === "1";
      b.disabled = true;
      try { await backend.setTopicFlags(b.dataset.lock, { locked: !on }); toast(on ? "Konu kilidi açıldı." : "Konu kilitlendi."); renderMod(); }
      catch (e) { toast(e.message || "Güncellenemedi.", true); b.disabled = false; }
    };
  });
  content().querySelectorAll("[data-del-topic]").forEach(b => {
    b.onclick = async () => {
      if (!confirm(`"${b.dataset.title}" konusu ve tüm yanıtları silinsin mi?`)) return;
      b.disabled = true;
      try { await backend.deleteTopic(b.dataset.delTopic); toast("Konu silindi."); }
      catch (e) { toast(e.message || "Silinemedi.", true); b.disabled = false; }
    };
  });
}

/* ==================== üyeler ==================== */
const dateOnly = ts => ts ? new Date(Number(ts)).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "—";

function userRowHtml(u) {
  const ban = banOf(u.uid);
  const banned = banActive(ban);
  const role = roleOfUid(u.uid);
  const self = state.user && u.uid === state.user.uid;
  const canRole = !self && !u.guest;
  const roleSel = `<select class="role-select" data-role="${esc(u.uid)}" data-current="${role}" ${canRole ? "" : "disabled"}
      title="${self ? "Kendi rolünü değiştiremezsin" : u.guest ? "Misafir hesaplara rol verilemez" : "Rol seç"}">
      <option value="member"${role === "member" ? " selected" : ""}>Üye</option>
      <option value="mod"${role === "mod" ? " selected" : ""}>Moderatör</option>
      <option value="admin"${role === "admin" ? " selected" : ""}>Yönetici</option>
    </select>`;
  return `<div class="arow user-row" data-name="${esc((u.name || "").toLowerCase())}" data-uid="${esc(u.uid)}" data-role="${role}" data-guest="${u.guest ? "1" : "0"}" data-banned="${banned ? "1" : "0"}">
    ${avatar(u.name, u.avatar)}
    <div class="main">
      <b>${esc(u.name)}
        ${role === "admin" ? '<span class="badge admin">Yönetici</span>' : role === "mod" ? '<span class="badge mod">Moderatör</span>' : ""}
        ${u.guest ? '<span class="badge guest">Misafir</span>' : ""}
        ${banned ? '<span class="badge banned">Banlı</span>' : ""}
        ${self ? '<span class="badge">Sen</span>' : ""}
      </b>
      <small>${nfmt(u.topicCount)} konu · ${nfmt(u.replyCount)} mesaj · Katılım: ${esc(dateOnly(u.createdAt))}</small>
      <small class="uid-small">${esc(u.uid)}</small>
    </div>
    <div class="acts">
      <a class="btn sm ghost" href="forum.html#/uye/${encodeURIComponent(u.uid)}" target="_blank" rel="noopener">Profil</a>
      ${roleSel}
      ${self ? "" : banned
        ? `<button class="btn sm" data-unban="${esc(u.uid)}">Banı kaldır</button>`
        : `<button class="btn sm danger" data-ban="${esc(u.uid)}">Banla</button>`}
    </div>
  </div>`;
}

function banRowHtml(b) {
  const u = state.users.find(x => x.uid === b.uid);
  const active = banActive(b);
  return `<div class="arow">
    <div class="main"><b>${esc(u ? u.name : b.uid)} ${active ? '<span class="badge banned">Aktif</span>' : '<span class="badge">Süresi geçmiş</span>'}</b>
      <small>Sebep: ${esc(b.reason || "—")} · ${b.until ? "Bitiş: " + esc(fullDate(b.until)) : "Süresiz"} · Veren: ${esc(b.byName || "—")} · ${timeAgo(b.createdAt)}</small></div>
    <div class="acts"><button class="btn sm ghost" data-unban="${esc(b.uid)}">Kaldır</button></div>
  </div>`;
}

async function renderUsers() {
  content().innerHTML = `<p class="mini-empty">Üyeler yükleniyor…</p>`;
  await fetchMembers();
  if (state.section !== "users" || !content()) return;
  const activeBans = state.bans.filter(banActive);
  const permErr = /permission-denied/i.test(String(backend.getDataError ? backend.getDataError() : ""));
  content().innerHTML = `
    <div class="page-head">
      <div><h1>Üyeler</h1><div class="sub">${nfmt(state.users.length)} üye · ${nfmt(state.admins.length)} yönetici · ${nfmt(state.mods.length)} moderatör · ${nfmt(activeBans.length)} aktif ban</div></div>
      <div class="users-tools">
        <button type="button" class="btn ghost sm" id="recountBtn">Sayaçları yenile</button>
        <select id="userFilter">
          <option value="">Tüm üyeler</option>
          <option value="admin">Yöneticiler</option>
          <option value="mod">Moderatörler</option>
          <option value="member">Üyeler</option>
          <option value="guest">Misafirler</option>
          <option value="banned">Banlılar</option>
        </select>
        <div class="search users-search"><input id="userSearch" placeholder="Ad veya UID ara..." autocomplete="off"></div>
      </div>
    </div>
    ${permErr ? `<div class="admin-card" style="border-color:#b45309"><h2 style="color:#fbbf24">Veri izni hatası (permission-denied)</h2><p class="kv" style="display:block;margin:0">Firestore güvenlik kuralları güncel değil; üye listesi okunamıyor. <b>Kurulum → “Bağlantıyı test et”</b> ile engellenen koleksiyonu gör, kuralları yeniden yayınla.</p></div>` : ""}
    <div class="admin-card">
      <h2>Kullanıcılar</h2>
      <div id="userRows">${state.users.map(userRowHtml).join("") || `<p class="mini-empty">Üye yok.</p>`}</div>
    </div>
    ${state.bans.length ? `<div class="admin-card"><h2>Ban kayıtları</h2>${state.bans.map(banRowHtml).join("")}</div>` : ""}
    ${state.mode === "demo" ? `<p class="mini-empty" style="text-align:left">Demo modunda roller yalnızca bu tarayıcıda saklanır. Demo yöneticisi <b>admin@demo.local</b> hesabıdır; diğer e-posta hesapları üye olarak başlar. Misafir hesaplara rol verilemez. Ban işlemleri demo modda da çalışır.</p>` : ""}`;

  const search = document.getElementById("userSearch");
  const filterSel = document.getElementById("userFilter");
  const applyUserFilter = () => {
    const q = search.value.trim().toLowerCase();
    const f = filterSel.value;
    document.querySelectorAll("#userRows .user-row").forEach(row => {
      let ok = !q || row.dataset.name.includes(q) || row.dataset.uid.toLowerCase().includes(q);
      if (f === "banned") ok = ok && row.dataset.banned === "1";
      else if (f === "guest") ok = ok && row.dataset.guest === "1";
      else if (f) ok = ok && row.dataset.role === f && row.dataset.guest !== "1";
      row.hidden = !ok;
    });
  };
  search.addEventListener("input", applyUserFilter);
  filterSel.addEventListener("change", applyUserFilter);

  const recountBtn = document.getElementById("recountBtn");
  if (recountBtn) recountBtn.onclick = async () => {
    if (!confirm("Rütbe puanları için konu ve yanıt sayaçları yeniden hesaplanacak. Devam edilsin mi?")) return;
    recountBtn.disabled = true;
    recountBtn.textContent = "Hesaplanıyor…";
    try {
      const r = await backend.recountActivity();
      toast(`Sayaçlar yenilendi: ${nfmt(r.users)} üye, ${nfmt(r.topics)} konu${r.updated != null ? `, ${nfmt(r.updated)} profil güncellendi` : ""}.`);
      renderUsers();
    } catch (e) {
      toast(e.message || "Sayaçlar yenilenemedi.", true);
      recountBtn.disabled = false;
      recountBtn.textContent = "Sayaçları yenile";
    }
  };

  content().querySelectorAll("[data-ban]").forEach(b => {
    b.onclick = () => openBanDialog(state.users.find(u => u.uid === b.dataset.ban));
  });
  content().querySelectorAll("[data-unban]").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Bu kullanıcının banı kaldırılsın mı?")) return;
      b.disabled = true;
      try {
        await backend.unbanUser(b.dataset.unban);
        toast("Ban kaldırıldı.");
        renderUsers();
      } catch (e) { toast(e.message || "Ban kaldırılamadı.", true); b.disabled = false; }
    };
  });
  content().querySelectorAll(".role-select[data-role]").forEach(sel => {
    sel.onchange = async () => {
      const uid = sel.dataset.role;
      const old = sel.dataset.current;
      const role = sel.value;
      if (role === old) return;
      const u = state.users.find(x => x.uid === uid);
      if (!confirm(`${u ? u.name : uid} kullanıcısının rolü "${roleText(role)}" yapılsın mı?`)) { sel.value = old; return; }
      sel.disabled = true;
      try {
        await backend.setRole(uid, role);
        toast(`Rol güncellendi: ${roleText(role)}.`);
        renderUsers();
      } catch (e) {
        toast(e.message || "Rol güncellenemedi.", true);
        sel.disabled = false;
        sel.value = old;
      }
    };
  });
}

function openBanDialog(u) {
  if (!u) return;
  if (u.uid === state.user.uid) return toast("Kendi hesabını banlayamazsın.", true);
  const warning = isAdminUid(u.uid) ? "Bu kullanıcı yönetici; yine de banlanacak. "
    : isModUid(u.uid) ? "Bu kullanıcı moderatör; yine de banlanacak. " : "";
  const wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.id = "banModal";
  wrap.innerHTML = `<div class="modal-card">
    <button class="modal-x" id="banX" aria-label="Kapat">×</button>
    <h2>${esc(u.name)} kullanıcısını banla</h2>
    <div class="form">
      <div class="field"><label for="banReason">Sebep *</label>
        <textarea id="banReason" maxlength="200" style="min-height:5rem" placeholder="Kural ihlali, spam, hakaret..."></textarea></div>
      <div class="field"><label for="banDays">Süre</label>
        <select id="banDays">
          <option value="1">1 gün</option>
          <option value="7" selected>7 gün</option>
          <option value="30">30 gün</option>
          <option value="0">Süresiz</option>
        </select></div>
      <p class="kv" style="display:block;margin:0">${warning}Banlı kullanıcı yeni konu açamaz ve yanıt yazamaz; mevcut içerikleri silinmez.</p>
      <div class="quick"><button class="btn primary" id="banGo">Banla</button><button class="btn ghost" id="banCancel">Vazgeç</button></div>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  const close = () => { document.removeEventListener("keydown", onKey); wrap.remove(); };
  function onKey(ev) { if (ev.key === "Escape") close(); }
  document.addEventListener("keydown", onKey);
  wrap.addEventListener("click", ev => { if (ev.target === wrap) close(); });
  document.getElementById("banX").onclick = close;
  document.getElementById("banCancel").onclick = close;
  document.getElementById("banGo").onclick = async ev => {
    const reason = document.getElementById("banReason").value.trim();
    const days = Number(document.getElementById("banDays").value) || 0;
    if (!reason) return toast("Ban sebebi yaz.", true);
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      await backend.banUser(u.uid, { reason, days });
      close();
      toast("Kullanıcı banlandı.");
      renderUsers();
    } catch (e) {
      toast(e.message || "Banlanamadı.", true);
      btn.disabled = false;
    }
  };
  setTimeout(() => document.getElementById("banReason")?.focus(), 60);
}

/* ==================== kategoriler ==================== */
function upsertCat(cat) {
  const list = state.cats.filter(c => c.id !== cat.id);
  list.push(cat);
  list.sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99));
  state.cats = list;
}

function renderCats() {
  const rows = state.cats.map(c => `<div class="cat-ed" data-id="${esc(c.id)}">
      <code>${esc(c.id)}</code>
      <input data-f="name" value="${esc(c.name)}" placeholder="Ad">
      <input data-f="desc" value="${esc(c.desc || "")}" placeholder="Açıklama">
      <input data-f="order" type="number" min="0" value="${esc(c.order ?? 0)}" style="width:4.5rem">
      <div class="acts" style="display:flex;gap:.35rem">
        <button class="btn sm" data-save-cat>Kaydet</button>
        <button class="btn sm danger" data-del-cat>Sil</button>
      </div>
    </div>`).join("");

  content().innerHTML = `
    <div class="page-head"><div><h1>Kategoriler</h1><div class="sub">Forum bölümleri</div></div></div>
    <div class="admin-card">
      <h2>Bölümler</h2>
      ${rows || `<p class="mini-empty">Henüz bölüm yok.</p>`}
    </div>
    <div class="admin-card">
      <h2>Yeni bölüm</h2>
      <div class="cat-ed">
        <input id="ncName" placeholder="Ad (örn. Oyun)">
        <input id="ncDesc" placeholder="Kısa açıklama">
        <input id="ncOrder" type="number" min="0" value="${state.cats.length + 1}" style="width:4.5rem">
        <button class="btn primary sm" id="ncAdd">Ekle</button>
      </div>
    </div>`;

  content().querySelectorAll(".cat-ed[data-id]").forEach(row => {
    const id = row.dataset.id;
    row.querySelector("[data-save-cat]").onclick = async () => {
      const name = row.querySelector('[data-f="name"]').value.trim();
      const desc = row.querySelector('[data-f="desc"]').value.trim();
      const order = Number(row.querySelector('[data-f="order"]').value) || 99;
      if (!name) return toast("Ad boş olamaz.", true);
      try {
        await backend.saveCategory({ id, name, desc, order });
        upsertCat({ ...state.cats.find(c => c.id === id), id, name, desc, order });
        toast("Kaydedildi.");
        renderSection();
      } catch (e) { toast(e.message || "Kaydedilemedi.", true); }
    };
    row.querySelector("[data-del-cat]").onclick = async () => {
      const used = state.topics.filter(t => t.catId === id).length;
      if (used) return toast(`Bu bölümde ${used} konu var; önce konuları taşı ya da sil.`, true);
      if (!confirm(`"${id}" bölümü silinsin mi?`)) return;
      try {
        await backend.deleteCategory(id);
        state.cats = state.cats.filter(c => c.id !== id);
        toast("Bölüm silindi.");
        renderSection();
      } catch (e) { toast(e.message || "Silinemedi.", true); }
    };
  });

  document.getElementById("ncAdd").onclick = async () => {
    const name = document.getElementById("ncName").value.trim();
    const desc = document.getElementById("ncDesc").value.trim();
    const order = Number(document.getElementById("ncOrder").value) || state.cats.length + 1;
    if (!name) return toast("Bölüm adı gerekli.", true);
    try {
      const id = await backend.saveCategory({ name, desc, order });
      upsertCat({ id, name, desc, order });
      toast("Bölüm eklendi.");
      renderSection();
    } catch (e) { toast(e.message || "Eklenemedi.", true); }
  };
}

/* ==================== sayfalar ==================== */
function renderPages() {
  const ed = state.pageEdit;
  content().innerHTML = `
    <div class="page-head"><div><h1>Sayfalar</h1><div class="sub">Teknoloji gibi statik sayfalar</div></div>
      <button class="btn primary sm" id="newPageBtn">+ Yeni sayfa</button></div>
    <div class="admin-card">
      <h2>Mevcut sayfalar</h2>
      ${state.pages.map(p => `<div class="arow">
        <div class="main"><b>${esc(p.title || p.id)}</b><small>/sayfa/${esc(p.id)}${p.updatedAt ? " · " + timeAgo(p.updatedAt) : ""}</small></div>
        <div class="acts">
          <a class="btn sm ghost" href="forum.html#/sayfa/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Aç</a>
          <button class="btn sm" data-edit-page="${esc(p.id)}">Düzenle</button>
          <button class="btn sm danger" data-del-page="${esc(p.id)}">Sil</button>
        </div></div>`).join("") || `<p class="mini-empty">Sayfa yok. “Varsayılan içeriği oluştur” ile Teknoloji sayfasını ekleyebilirsin.</p>`}
    </div>
    ${ed ? pageEditorHtml(ed) : ""}`;

  content().querySelectorAll("[data-edit-page]").forEach(b => {
    b.onclick = () => {
      const p = state.pages.find(x => x.id === b.dataset.editPage);
      if (!p) return;
      state.pageEdit = { isNew: false, slug: p.id, title: p.title || "", body: p.body || "" };
      renderPages();
    };
  });
  content().querySelectorAll("[data-del-page]").forEach(b => {
    b.onclick = async () => {
      if (!confirm(`"${b.dataset.delPage}" sayfası silinsin mi?`)) return;
      try {
        await backend.deletePage(b.dataset.delPage);
        if (state.pageEdit && state.pageEdit.slug === b.dataset.delPage && !state.pageEdit.isNew) state.pageEdit = null;
        toast("Sayfa silindi."); renderPages();
      } catch (e) { toast(e.message || "Silinemedi.", true); }
    };
  });
  document.getElementById("newPageBtn").onclick = () => {
    state.pageEdit = { isNew: true, slug: "", title: "", body: "" };
    renderPages();
  };

  if (ed) bindPageEditor();
}

function pageEditorHtml(ed) {
  return `<div class="admin-card" id="pageEditor">
    <h2>${ed.isNew ? "Yeni sayfa" : "Sayfayı düzenle"}</h2>
    <div class="form">
      <div class="form-grid">
        <div class="field"><label>Slug (adres)</label>
          <input id="pSlug" value="${esc(ed.slug)}" ${ed.isNew ? "" : "disabled"} placeholder="teknoloji"></div>
        <div class="field"><label>Başlık</label>
          <input id="pTitle" value="${esc(ed.title)}" placeholder="Teknoloji"></div>
      </div>
      <div class="field"><label>İçerik (Markdown)</label>
        <textarea id="pBody" style="min-height:16rem">${esc(ed.body)}</textarea></div>
      <div class="page-tools">
        <button class="btn primary" id="pSave">Kaydet</button>
        <button class="btn ghost" id="pPreview">Önizle</button>
        <button class="btn ghost" id="pCancel">Vazgeç</button>
      </div>
      <div class="page-preview" id="pPrev" hidden><div class="prose"></div></div>
    </div>
  </div>`;
}

function bindPageEditor() {
  const ed = state.pageEdit;
  const slug = document.getElementById("pSlug");
  const title = document.getElementById("pTitle");
  const body = document.getElementById("pBody");

  slug.oninput = () => { ed.slug = slug.value; };
  title.oninput = () => { ed.title = title.value; };
  body.oninput = () => { ed.body = body.value; };

  document.getElementById("pPreview").onclick = () => {
    const box = document.getElementById("pPrev");
    box.hidden = !box.hidden;
    if (!box.hidden) box.querySelector(".prose").innerHTML = mdToHtml(body.value);
  };
  document.getElementById("pCancel").onclick = () => { state.pageEdit = null; renderPages(); };
  document.getElementById("pSave").onclick = async () => {
    const s = ed.isNew ? slugify(slug.value) : ed.slug;
    const t = title.value.trim();
    if (!s) return toast("Slug gerekli.", true);
    if (!t) return toast("Başlık gerekli.", true);
    try {
      await backend.savePage(s, { title: t, body: body.value });
      state.pageEdit = null;
      toast("Sayfa kaydedildi.");
      renderPages();
    } catch (e) { toast(e.message || "Kaydedilemedi.", true); }
  };
}

/* ==================== haberler ==================== */
const sanitizeHtml = html => window.DOMPurify
  ? DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })
  : String(html || "").replace(/<script[\s\S]*?<\/script>/gi, "");

function renderNews() {
  const ed = state.newsEdit;
  const cats = [...new Set([...state.cats.map(c => c.name), "Donanım", "Yazılım", "Oyun", "Rehber", "Duyuru"])].filter(Boolean);
  content().innerHTML = `
    <div class="page-head"><div><h1>Haberler</h1><div class="sub">Ana sayfada yalnızca yöneticilerin yayınladığı haberler görünür</div></div>
      <button class="btn primary sm" id="newNewsBtn">+ Yeni haber</button></div>
    <div class="admin-card">
      <h2>Yayınlanan haberler</h2>
      ${state.news.map(n => `<div class="arow">
        <div class="main"><b>${esc(n.title)}</b><small>${n.category ? esc(n.category) + " · " : ""}${n.createdAt ? fullDate(n.createdAt) : ""}</small></div>
        <div class="acts">
          <a class="btn sm ghost" href="index.html#/haber/${encodeURIComponent(n.id)}" target="_blank" rel="noopener">Aç</a>
          <button class="btn sm" data-edit-news="${esc(n.id)}">Düzenle</button>
          <button class="btn sm danger" data-del-news="${esc(n.id)}">Sil</button>
        </div></div>`).join("") || `<p class="mini-empty">Henüz haber yok. “+ Yeni haber” ile ilk haberi yaz.</p>`}
    </div>
    ${ed ? newsEditorHtml(ed) : ""}`;

  content().querySelectorAll("[data-edit-news]").forEach(b => {
    b.onclick = () => {
      const n = state.news.find(x => x.id === b.dataset.editNews);
      if (!n) return;
      state.newsEdit = { isNew: false, id: n.id, title: n.title || "", category: n.category || "", cover: n.cover || "", excerpt: n.excerpt || "", body: n.body || "" };
      renderNews();
    };
  });
  content().querySelectorAll("[data-del-news]").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Bu haber silinsin mi?")) return;
      try {
        await backend.deleteNews(b.dataset.delNews);
        if (state.newsEdit && state.newsEdit.id === b.dataset.delNews && !state.newsEdit.isNew) state.newsEdit = null;
        toast("Haber silindi.");
        renderNews();
      } catch (e) { toast(e.message || "Silinemedi.", true); }
    };
  });
  document.getElementById("newNewsBtn").onclick = () => {
    state.newsEdit = { isNew: true, id: "", title: "", category: "", cover: "", excerpt: "", body: "" };
    renderNews();
    const t = document.getElementById("nTitle");
    if (t) t.focus();
  };

  if (ed) bindNewsEditor(cats);
}

function newsEditorHtml(ed) {
  return `<div class="admin-card" id="newsEditor">
    <h2>${ed.isNew ? "Yeni haber" : "Haberi düzenle"}</h2>
    <div class="form">
      <div class="form-grid">
        <div class="field"><label>Başlık</label><input id="nTitle" value="${esc(ed.title)}" maxlength="140" placeholder="Haber başlığı"></div>
        <div class="field"><label>Kategori</label><input id="nCat" value="${esc(ed.category)}" maxlength="30" list="newsCatList" placeholder="Donanım, Yazılım, Oyun...">
          <datalist id="newsCatList"></datalist></div>
      </div>
      <div class="field"><label>Kapak görseli (URL, isteğe bağlı)</label><input id="nCover" value="${esc(ed.cover)}" placeholder="https://.../kapak.jpg"></div>
      <div class="field"><label>Özet (boş bırakılırsa içerikten alınır)</label><textarea id="nExcerpt" maxlength="240" style="min-height:4rem">${esc(ed.excerpt)}</textarea></div>
      <div class="field"><label>İçerik</label>
        <div class="rte">
          <div class="rte-tool" role="toolbar" aria-label="Metin biçimlendirme">
            <button type="button" data-cmd="bold" title="Kalın"><b>B</b></button>
            <button type="button" data-cmd="italic" title="İtalik"><i>I</i></button>
            <button type="button" data-cmd="underline" title="Altı çizili"><u>U</u></button>
            <span class="rte-sep"></span>
            <button type="button" data-cmd="formatBlock" data-val="h2" title="Büyük başlık">H2</button>
            <button type="button" data-cmd="formatBlock" data-val="h3" title="Küçük başlık">H3</button>
            <button type="button" data-cmd="formatBlock" data-val="p" title="Paragraf">¶</button>
            <span class="rte-sep"></span>
            <button type="button" data-cmd="insertUnorderedList" title="Madde listesi">•</button>
            <button type="button" data-cmd="insertOrderedList" title="Numaralı liste">1.</button>
            <button type="button" data-cmd="formatBlock" data-val="blockquote" title="Alıntı">❝</button>
            <span class="rte-sep"></span>
            <button type="button" data-cmd="createLink" title="Bağlantı">🔗</button>
            <button type="button" data-cmd="insertImage" title="Görsel">🖼</button>
            <button type="button" data-cmd="removeFormat" title="Biçimi temizle">✕</button>
            <span class="rte-sep"></span>
            <button type="button" data-cmd="undo" title="Geri al">↶</button>
            <button type="button" data-cmd="redo" title="Yinele">↷</button>
          </div>
          <div class="rte-body" id="nBody" contenteditable="true">${ed.body || "<p><br></p>"}</div>
        </div>
      </div>
      <div class="page-tools">
        <button class="btn primary" id="nSave">${ed.isNew ? "Yayınla" : "Kaydet"}</button>
        <button class="btn ghost" id="nPreview">Önizle</button>
        <button class="btn ghost" id="nCancel">Vazgeç</button>
      </div>
      <div class="page-preview" id="nPrev" hidden><div class="prose"></div></div>
    </div>
  </div>`;
}

function bindNewsEditor(cats) {
  const ed = state.newsEdit;
  const body = document.getElementById("nBody");
  const list = document.getElementById("newsCatList");
  if (list) list.innerHTML = cats.map(c => `<option value="${esc(c)}">`).join("");

  document.querySelectorAll(".rte-tool [data-cmd]").forEach(b => {
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => {
      const cmd = b.dataset.cmd;
      let val = b.dataset.val || null;
      if (cmd === "createLink" || cmd === "insertImage") {
        const url = prompt(cmd === "createLink" ? "Bağlantı adresi (https://...)" : "Görsel adresi (https://...)");
        if (!url || !/^https?:\/\//i.test(url.trim())) return;
        val = url.trim();
      }
      document.execCommand(cmd, false, val);
      body.focus();
    };
  });

  document.getElementById("nPreview").onclick = () => {
    const box = document.getElementById("nPrev");
    box.hidden = !box.hidden;
    if (!box.hidden) box.querySelector(".prose").innerHTML = sanitizeHtml(body.innerHTML);
  };
  document.getElementById("nCancel").onclick = () => { state.newsEdit = null; renderNews(); };
  document.getElementById("nSave").onclick = async () => {
    const title = document.getElementById("nTitle").value.trim();
    if (title.length < 3) return toast("Başlık en az 3 karakter olmalı.", true);
    const html = sanitizeHtml(body.innerHTML);
    if (!html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()) return toast("İçerik boş olamaz.", true);
    if (html.length > 60000) return toast("İçerik çok uzun; en fazla 60.000 karakter olabilir.", true);
    const btn = document.getElementById("nSave");
    btn.disabled = true;
    try {
      await backend.saveNews(ed.isNew ? null : ed.id, {
        title,
        category: document.getElementById("nCat").value.trim(),
        cover: document.getElementById("nCover").value.trim(),
        excerpt: document.getElementById("nExcerpt").value.trim(),
        body: html,
        authorName: (state.profile && state.profile.name) || state.user.name
      });
      state.newsEdit = null;
      toast(ed.isNew ? "Haber yayınlandı." : "Haber güncellendi.");
      renderNews();
    } catch (e) {
      toast(e.message || "Kaydedilemedi.", true);
      btn.disabled = false;
    }
  };
}

/* ==================== site kurucu ==================== */
function builderLinkRow(kind, l = {}) {
  return `<div class="link-row" data-linkrow="${kind}">
    <input data-lk="label" value="${esc(l.label || "")}" placeholder="Etiket" maxlength="40">
    <input data-lk="href" value="${esc(l.href || "")}" placeholder="#/sayfa/teknoloji veya https://...">
    <button type="button" class="btn sm danger" data-rmrow>Sil</button>
  </div>`;
}

function readBuilderLinks(kind) {
  return [...document.querySelectorAll(`[data-linkrow="${kind}"]`)].reduce((rows, row) => {
    const label = (row.querySelector('[data-lk="label"]').value || "").trim();
    const href = (row.querySelector('[data-lk="href"]').value || "").trim();
    if (label && href) rows.push({ label, href });
    return rows;
  }, []);
}

function hexOr(v, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : fallback;
}

async function renderSettings() {
  let cfg = {};
  try { cfg = await backend.getConfig(); } catch {}
  if (state.section !== "settings" || !content()) return;
  const d = DA.defaults.site;
  const c = { ...d, ...cfg };
  const ann = { ...d.announcement, ...(cfg.announcement || {}) };
  const promo = { ...d.promo, ...(cfg.promo || {}) };
  const nav = (Array.isArray(cfg.navLinks) ? cfg.navLinks : d.navLinks).filter(x => x && x.label && x.href);
  const newsNav = (Array.isArray(cfg.newsNavLinks) ? cfg.newsNavLinks : d.newsNavLinks).filter(x => x && x.label && x.href);
  const foot = (Array.isArray(cfg.footerLinks) ? cfg.footerLinks : d.footerLinks).filter(x => x && x.label && x.href);
  const on = v => v === false ? "" : " checked";

  content().innerHTML = `
    <div class="page-head"><div><h1>Site kurucu</h1><div class="sub">WordPress benzeri: kimlik, ana sayfa, menü, duyuru, tanıtım ve alt bilgiyi buradan düzenle</div></div>
      <div class="quick"><a class="btn ghost sm" href="index.html" target="_blank" rel="noopener">Siteyi aç</a><button class="btn primary sm" data-save>Kaydet</button></div></div>

    <div class="admin-card">
      <h2>Kimlik ve tema</h2>
      <div class="builder-grid">
        <div class="field"><label>Site adı</label><input id="cTitle" value="${esc(c.title)}" maxlength="30"></div>
        <div class="field"><label>Slogan (sekme başlığı)</label><input id="cTagline" value="${esc(c.tagline || "")}" maxlength="40" placeholder="Teknoloji Forumu"></div>
      </div>
      <div class="field" style="margin-top:.85rem"><label>Açıklama (arama motoru)</label><textarea id="cDesc" maxlength="180" style="min-height:4rem">${esc(c.description || "")}</textarea></div>
      <div class="builder-grid" style="margin-top:.85rem">
        <div class="field"><label>Logo adresi</label><input id="cLogo" value="${esc(c.logo || "")}" placeholder="images/logo.png veya https://..."></div>
        <div class="field"><label>Ana renk</label>
          <div class="builder-color"><input type="color" id="cAccentPick" value="${hexOr(c.accent, d.accent)}"><input type="text" id="cAccent" value="${esc(hexOr(c.accent, d.accent))}" maxlength="7"></div></div>
        <div class="field"><label>İkincil renk</label>
          <div class="builder-color"><input type="color" id="cAccent2Pick" value="${hexOr(c.accent2, d.accent2)}"><input type="text" id="cAccent2" value="${esc(hexOr(c.accent2, d.accent2))}" maxlength="7"></div></div>
      </div>
    </div>

    <div class="admin-card">
      <h2>Ana sayfa</h2>
      <div class="builder-grid">
        <div class="field"><label>Karşılama başlığı</label><input id="cHeroTitle" value="${esc(c.heroTitle || "")}" maxlength="60" placeholder="${esc(d.title)} Forum"></div>
        <div class="field"><label>Karşılama metni</label><input id="cHeroText" value="${esc(c.heroText || "")}" maxlength="160"></div>
        <div class="field"><label>Birincil buton</label><input id="cHeroBtn1" value="${esc(c.heroBtn1 || "")}" maxlength="30"></div>
        <div class="field"><label>İkincil buton metni</label><input id="cHeroBtn2" value="${esc(c.heroBtn2 || "")}" maxlength="30"></div>
        <div class="field"><label>İkincil buton bağlantısı</label><input id="cHeroBtn2Href" value="${esc(c.heroBtn2Href || "")}" placeholder="#/sayfa/teknoloji"></div>
      </div>
      <div style="margin-top:.8rem">
        <label class="checkline"><input type="checkbox" id="cShowStats"${on(c.showStats)}> İstatistikleri göster (konu, mesaj, bölüm, üye)</label>
        <label class="checkline"><input type="checkbox" id="cShowCats"${on(c.showCategories)}> Bölümler listesini göster</label>
        <label class="checkline"><input type="checkbox" id="cShowLatest"${on(c.showLatest)}> Son konular listesini göster</label>
      </div>
    </div>

    <div class="admin-card">
      <h2>Duyuru şeridi</h2>
      <label class="checkline"><input type="checkbox" id="cAnnOn"${ann.enabled ? " checked" : ""}> Duyuruyu ana sayfada göster</label>
      <div class="field" style="margin-top:.6rem"><label>Duyuru metni</label><textarea id="cAnnText" maxlength="220" style="min-height:4rem">${esc(ann.text || "")}</textarea></div>
    </div>

    <div class="admin-card">
      <h2>Kurallar sayfası</h2>
      <p class="builder-sub">Boş bırakırsan sitenin yerleşik kural metni gösterilir. Yazarsan bu metin kullanılır (satır araları ve bağlantılar korunur).</p>
      <div class="field"><label>Başlık</label><input id="cRulesTitle" value="${esc(c.rulesTitle || "")}" maxlength="50" placeholder="Forum kuralları"></div>
      <div class="field" style="margin-top:.7rem"><label>Kural metni</label><textarea id="cRulesText" maxlength="8000" style="min-height:8rem">${esc(c.rulesText || "")}</textarea></div>
    </div>

    <div class="admin-card">
      <h2>Haber sayfası</h2>
      <div class="field"><label>Haber listesi başlığı</label><input id="cNewsHeading" value="${esc(c.newsHeading || "")}" maxlength="40" placeholder="Son haberler"></div>
      <p class="builder-sub" style="margin:.8rem 0 .5rem">Haber sayfası üst menüsü. <code>#/...</code> bağlantıları foruma yönlenir.</p>
      <div id="newsvBox">${newsNav.map(l => builderLinkRow("newsv", l)).join("")}</div>
      <button type="button" class="btn sm ghost" id="newsvAdd">+ Bağlantı ekle</button>
    </div>

    <div class="admin-card">
      <h2>Üst menü</h2>
      <p class="builder-sub">Site içi bağlantı: <code>#/sayfa/teknoloji</code> · dış bağlantı: <code>https://...</code> · dosya: <code>donanimavcisi.apk</code></p>
      <div id="navBox">${nav.map(l => builderLinkRow("nav", l)).join("")}</div>
      <button type="button" class="btn sm ghost" id="navAdd">+ Bağlantı ekle</button>
    </div>

    <div class="admin-card">
      <h2>Android tanıtımı</h2>
      <label class="checkline"><input type="checkbox" id="cPromoOn"${promo.enabled !== false ? " checked" : ""}> Tanıtım kartını göster</label>
      <div class="builder-grid" style="margin-top:.6rem">
        <div class="field"><label>Başlık</label><input id="cPromoTitle" value="${esc(promo.title || "")}" maxlength="60"></div>
        <div class="field"><label>Metin</label><input id="cPromoText" value="${esc(promo.text || "")}" maxlength="140"></div>
        <div class="field"><label>Buton etiketi</label><input id="cPromoLabel" value="${esc(promo.label || "")}" maxlength="30"></div>
        <div class="field"><label>Buton bağlantısı</label><input id="cPromoUrl" value="${esc(promo.url || "")}" placeholder="donanimavcisi.apk veya https://..."></div>
      </div>
    </div>

    <div class="admin-card">
      <h2>Alt bilgi</h2>
      <div class="field"><label>Alt bilgi metni</label><input id="cFootText" value="${esc(c.footerText || "")}" maxlength="120"></div>
      <p class="builder-sub" style="margin-top:.8rem">Alt bilgi bağlantıları</p>
      <div id="footBox">${foot.map(l => builderLinkRow("foot", l)).join("")}</div>
      <button type="button" class="btn sm ghost" id="footAdd">+ Bağlantı ekle</button>
    </div>

    <div class="admin-card">
      <h2>Özel CSS</h2>
      <p class="builder-sub">Gelişmiş: siteye ek stil. Renkler için yukarıdaki renk seçicileri yeterli.</p>
      <div class="field"><textarea id="cCss" spellcheck="false" style="min-height:9rem;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.8rem" placeholder=".hero{...}">${esc(c.customCss || "")}</textarea></div>
    </div>

    <div class="quick"><button class="btn primary" data-save>Kaydet</button></div>`;

  const bindColor = (pickId, textId) => {
    const pick = document.getElementById(pickId), text = document.getElementById(textId);
    pick.oninput = () => { text.value = pick.value; };
    text.oninput = () => { const v = text.value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) pick.value = v; };
  };
  bindColor("cAccentPick", "cAccent");
  bindColor("cAccent2Pick", "cAccent2");

  ["nav", "foot", "newsv"].forEach(kind => {
    const box = document.getElementById(kind + "Box");
    const add = document.getElementById(kind + "Add");
    const wire = () => box.querySelectorAll("[data-rmrow]").forEach(b => { b.onclick = () => b.closest(".link-row").remove(); });
    add.onclick = () => { box.insertAdjacentHTML("beforeend", builderLinkRow(kind)); wire(); };
    wire();
  });

  const val = id => {
    const el = document.getElementById(id);
    if (!el) return "";
    return el.type === "checkbox" ? el.checked : el.value;
  };

  content().querySelectorAll("[data-save]").forEach(btn => {
    btn.onclick = async () => {
      const data = {
        title: String(val("cTitle")).trim() || d.title,
        tagline: String(val("cTagline")).trim(),
        description: String(val("cDesc")).trim(),
        logo: imgSrc(String(val("cLogo")).trim()) || d.logo,
        accent: hexOr(String(val("cAccent")).trim(), d.accent),
        accent2: hexOr(String(val("cAccent2")).trim(), d.accent2),
        heroTitle: String(val("cHeroTitle")).trim(),
        heroText: String(val("cHeroText")).trim(),
        heroBtn1: String(val("cHeroBtn1")).trim() || d.heroBtn1,
        heroBtn2: String(val("cHeroBtn2")).trim(),
        heroBtn2Href: String(val("cHeroBtn2Href")).trim(),
        showStats: !!val("cShowStats"),
        showCategories: !!val("cShowCats"),
        showLatest: !!val("cShowLatest"),
        navLinks: readBuilderLinks("nav"),
        newsHeading: String(val("cNewsHeading")).trim(),
        newsNavLinks: readBuilderLinks("newsv"),
        announcement: { enabled: !!val("cAnnOn"), text: String(val("cAnnText")).trim() },
        rulesTitle: String(val("cRulesTitle")).trim(),
        rulesText: String(val("cRulesText")).trim(),
        promo: {
          enabled: !!val("cPromoOn"),
          title: String(val("cPromoTitle")).trim(),
          text: String(val("cPromoText")).trim(),
          label: String(val("cPromoLabel")).trim(),
          url: String(val("cPromoUrl")).trim()
        },
        footerText: String(val("cFootText")).trim(),
        footerLinks: readBuilderLinks("foot"),
        customCss: String(val("cCss"))
      };
      content().querySelectorAll("[data-save]").forEach(b => { b.disabled = true; });
      try {
        await backend.saveConfig(data);
        toast("Site ayarları kaydedildi.");
        if (state.section === "settings") renderSettings();
      } catch (e) {
        toast(e.message || "Kaydedilemedi.", true);
        const c = content();
        if (c) c.querySelectorAll("[data-save]").forEach(b => { b.disabled = false; });
      }
    };
  });
}

/* ==================== içe aktarma ==================== */
function renderImport() {
  content().innerHTML = `
    <div class="page-head"><div><h1>İçe aktar</h1><div class="sub">Repo’daki eski blog yazılarını foruma konu olarak taşı</div></div></div>
    <div class="admin-card" style="max-width:46rem">
      <p class="kv" style="display:block;margin:0 0 .8rem">Depodaki <code>posts/posts.json</code> ve Markdown dosyaları okunur; her yazı “Duyurular” bölümünde konu olur. Aynı başlıklı konular atlanır.</p>
      <button class="btn primary" id="importBtn">Eski yazıları aktar</button>
      <pre class="import-log" id="importLog" style="margin-top:.8rem">Hazır.</pre>
    </div>`;
  document.getElementById("importBtn").onclick = runImport;
}

async function runImport() {
  const btn = document.getElementById("importBtn");
  const log = document.getElementById("importLog");
  const write = s => { log.textContent += "\n" + s; log.scrollTop = log.scrollHeight; };
  btn.disabled = true;
  log.textContent = "Başlıyor…";
  const titles = new Set(state.topics.map(t => t.title));
  let made = 0, skipped = 0, failed = 0;
  try {
    const res = await fetch("posts/posts.json", { cache: "no-store" });
    if (!res.ok) throw new Error("posts/posts.json bulunamadı");
    const data = await res.json();
    const posts = data.posts || [];

    let cat = state.cats.find(c => c.id === "duyurular") || state.cats.find(c => c.name === "Duyurular");
    if (!cat) {
      write("• Duyurular bölümü oluşturuluyor…");
      await backend.saveCategory({ id: "duyurular", name: "Duyurular", desc: "Site haberleri ve duyurular", order: 1 });
      cat = { id: "duyurular" };
    }

    for (const p of posts) {
      if (titles.has(p.title)) { write("↷ Atlandı (zaten var): " + p.title); skipped++; continue; }
      try {
        const r = await fetch("posts/" + p.slug + ".md", { cache: "no-store" });
        if (!r.ok) throw new Error("Markdown bulunamadı");
        const md = await r.text();
        await backend.createTopic({ catId: cat.id, title: p.title, body: md, format: "markdown" });
        titles.add(p.title);
        made++;
        write("✓ Aktarıldı: " + p.title);
      } catch (e) {
        failed++;
        write("✗ Hata: " + p.title + " — " + (e.message || "bilinmeyen"));
      }
    }
    write(`Bitti: ${made} aktarıldı, ${skipped} atlandı, ${failed} hata.`);
    toast("İçe aktarma tamamlandı.");
  } catch (e) {
    write("Hata: " + (e.message || "bilinmeyen"));
    toast(e.message || "Aktarılamadı.", true);
  } finally { btn.disabled = false; }
}

/* ==================== kurulum ==================== */
async function renderSetup() {
  const cfg = (await DA.loadConfig()) || {};
  const configured = DA.configured(cfg);
  const pid = cfg.projectId || "";
  const base = pid ? `https://console.firebase.google.com/project/${encodeURIComponent(pid)}` : "";
  let rulesText = "";
  try { const rr = await fetch("firebase-rules.txt", { cache: "no-store" }); if (rr.ok) rulesText = await rr.text(); } catch {}
  if (state.section !== "setup" || !content()) return;
  const alert = backend.initError
    ? `<div class="demo-banner err-banner"><span>⚠️</span><div><b>Firebase başlatılamadı:</b> ${esc(backend.initError)}</div></div>`
    : "";
  content().innerHTML = `
    <div class="page-head"><div><h1>Kurulum</h1><div class="sub">Firebase bağlantısı ve yönetici yetkisi</div></div></div>
    ${alert}
    <div class="admin-card">
      <h2>Durum</h2>
      <div class="kv">Veri kaynağı: <b>${state.mode === "demo" ? "Demo (yalnızca bu tarayıcı)" : "Firebase"}</b></div>
      <div class="kv" style="margin-top:.5rem">firebase-config.json: <b>${configured ? "dolu görünüyor" : "boş / eksik"}</b></div>
      <div class="kv" style="margin-top:.5rem">Yönetici UID: <span class="uid">${esc(state.user.uid)}</span>
        <button class="btn sm" data-copy-uid="${esc(state.user.uid)}">Kopyala</button></div>
      <div style="margin-top:.8rem"><button class="btn sm" id="diagBtn">Bağlantıyı test et</button></div>
      <pre class="code" id="diagOut" hidden style="margin-top:.6rem"></pre>
    </div>
    <div class="admin-card">
      <h2>Güvenlik kuralları (firebase-rules.txt)</h2>
      <p class="kv" style="display:block;margin:0 0 .6rem">Kuralların <b>tamamı</b> yayınlanmazsa üyeler, profiller ve Site kurucu <b>permission-denied</b> verir. Kopyala → Firestore → Rules → yapıştır → <b>Publish</b>.</p>
      <p style="display:flex;gap:.4rem;flex-wrap:wrap;margin:0">
        <button class="btn sm" id="copyRules">Kuralları kopyala</button>
        ${base ? `<a class="btn sm ghost" href="${base}/firestore/rules" target="_blank" rel="noopener">Kurallar sayfasını aç</a>` : ""}
      </p>
      <details style="margin-top:.6rem"><summary style="cursor:pointer;font-size:.83rem;color:var(--muted)">Kural metnini göster</summary>
        <pre class="code" id="rulesText" style="margin-top:.5rem">${esc(rulesText || "firebase-rules.txt okunamadı")}</pre></details>
    </div>
    <div class="admin-card">
      <h2>Menüler değişti: “Build” artık yok</h2>
      <p class="kv" style="display:block;margin:0 0 .6rem">Yeni Firebase konsolunda aradığın bölümler:</p>
      <ul class="steps">
        <li>Veritabanı: <b>Databases &amp; Storage → Firestore</b> (sihirbazda “Standard edition” seçilir)</li>
        <li>Giriş yöntemi: <b>Authentication</b> (sol menüde “Security” başlığı altında olabilir)</li>
        <li>Web config: sağ üst <b>⚙ → Project settings → General → Your apps</b></li>
      </ul>
      ${base ? `<p style="display:flex;gap:.4rem;flex-wrap:wrap;margin:.7rem 0 0">
        <a class="btn sm ghost" href="${base}/firestore/data" target="_blank" rel="noopener">Firestore’u aç</a>
        <a class="btn sm ghost" href="${base}/firestore/rules" target="_blank" rel="noopener">Kurallar</a>
        <a class="btn sm ghost" href="${base}/authentication/providers" target="_blank" rel="noopener">Authentication</a>
        <a class="btn sm ghost" href="${base}/settings/general" target="_blank" rel="noopener">Proje ayarları</a>
      </p>` : `<p class="kv" style="display:block;margin:.7rem 0 0">firebase-config.json içine projectId yazınca buraya doğrudan konsol bağlantıları gelir.</p>`}
    </div>
    <div class="admin-card">
      <h2>Adımlar</h2>
      <ol class="steps">
        <li>console.firebase.google.com → <b>Add project</b>.</li>
        <li><b>Databases &amp; Storage → Firestore → Create database</b> → Standard edition → bölge → <b>Production mode</b> → Create.</li>
        <li>Aynı sayfada <b>Rules</b> sekmesi → <code>firebase-rules.txt</code> içeriğini yapıştır → <b>Publish</b>. Profil, ban ve roller için <code>users</code>, <code>bans</code>, <code>admins</code>, <code>mods</code> kuralları gerekir; güncellemeden sonra tekrar yayınla.</li>
        <li><b>Authentication → Get started → Sign-in method</b> → <b>Email/Password</b> ve <b>Anonymous</b>’u etkinleştir.</li>
        <li><b>Authentication → Settings → Authorized domains</b> → GitHub Pages alan adını ekle (örn. <code>KULLANICI.github.io</code>); <code>localhost</code> zaten yetkili.</li>
        <li><b>⚙ → Project settings → General → Your apps → Web (&lt;/&gt;)</b> → config değerlerini <code>firebase-config.json</code>’a yaz, siteyi yenile.</li>
        <li>Bu hesabın UID’sini <b>Firestore → admins</b> koleksiyonuna belge kimliği (Document ID) olarak ekle. Panel açıldıktan sonra diğer roller <b>Üyeler</b> bölümündeki rol menüsünden verilir.</li>
        <li>Genel bakış → “Varsayılan içeriği oluştur”.</li>
      </ol>
    </div>
    <div class="admin-card">
      <h2>Sık hatalar</h2>
      <ul class="steps">
        <li><b>Hâlâ Demo modu:</b> config’de apiKey + projectId + appId üçü de dolu mu? Dosyayı GitHub’a da yükledin mi?</li>
        <li><b>unauthorized-domain:</b> 5. adımdaki Authorized domains listesi.</li>
        <li><b>Missing or insufficient permissions:</b> kurallar yayınlanmadı; 3. adımı uygula.</li>
        <li><b>auth/operation-not-allowed:</b> Email/Password veya Anonymous kapalı; 4. adımı uygula.</li>
      </ul>
      <p class="kv" style="display:block;margin:.6rem 0 0">Ayrıntılı anlatım: depodaki <b>README.md</b> → Firebase kurulumu.</p>
    </div>`;
  content().querySelectorAll("[data-copy-uid]").forEach(b => b.onclick = () => copyText(b.dataset.copyUid));
  const copyRulesBtn = document.getElementById("copyRules");
  if (copyRulesBtn) copyRulesBtn.onclick = () => copyText(rulesText || "firebase-rules.txt bulunamadı");
  document.getElementById("diagBtn").onclick = async () => {
    const out = document.getElementById("diagOut");
    out.hidden = false;
    out.textContent = "Test ediliyor…";
    if (backend.mode !== "firebase") {
      out.textContent = backend.initError
        ? "Firebase başlatılamadı: " + backend.initError
        : "Demo modundasın; gerçek Firebase bağlantısı yok. firebase-config.json’u doldurup siteyi yenile.";
      return;
    }
    if (!backend.diagnose) {
      try {
        await backend.getConfig();
        out.textContent = "Başarılı: Firestore okunabiliyor (config/site).";
      } catch (e) {
        out.textContent = "Hata: " + DA.helpers.authErrMsg(e) + (e && e.code ? " [" + e.code + "]" : "");
      }
      return;
    }
    const checks = await backend.diagnose();
    out.textContent = checks.map(c => (c.ok ? "✓ " : "✗ ") + c.name + (c.ok ? "" : " → " + c.error)).join("\n");
    if (checks.some(c => !c.ok && String(c.error).includes("permission-denied"))) {
      out.textContent += "\n\nKurallar güncel değil. Yukarıdaki “Kuralları kopyala” düğmesiyle metni al, Firebase Console → Firestore → Rules → Publish et, sonra sayfayı yenile.";
    }
  };
}

/* ==================== olaylar ==================== */
document.addEventListener("click", ev => {
  const el = ev.target.closest("[data-sec]");
  if (!el) return;
  ev.preventDefault();
  if (!state.isAdmin) return;
  state.section = el.dataset.sec;
  renderSection();
});

boot();
