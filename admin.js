"use strict";
/* DonanımAvcısı — yönetim paneli (Firebase Auth + Firestore; demo modda tarayıcı) */
const { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, imgSrc } = DA.helpers;

// Uzun basma / sağ tık menüsü uygulamadan dışarı çıkış yolu açıyordu; form alanları hariç engelle
document.addEventListener("contextmenu", (e) => {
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
  pageEdit: null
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
  userbox.innerHTML = `<a class="userchip" href="index.html#/uye/${encodeURIComponent(state.user.uid)}" target="_blank" rel="noopener" title="Profilim">${avatar(name, p.avatar)}<span><b>${esc(name)}</b><small>${role}</small></span></a><button class="btn ghost sm" id="adminLogout">Çıkış</button>`;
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
  view.innerHTML = `<section class="login-card">
    <h1>Yönetici yetkisi yok</h1>
    <p class="lead"><b>${esc(state.user.name)}</b> hesabıyla giriş yaptın ama bu hesap yönetici listesinde değil.</p>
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
        <a href="#" data-sec="mod">Moderasyon</a>
        <a href="#" data-sec="users">Üyeler</a>
        <a href="#" data-sec="cats">Kategoriler</a>
        <a href="#" data-sec="pages">Sayfalar</a>
        <a href="#" data-sec="settings">Site ayarları</a>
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
    </div>
    <div class="admin-card">
      <h2>Hesap</h2>
      <div class="kv">Giriş: <b>${esc(state.user.name)}</b>${state.user.email ? " · " + esc(state.user.email) : ""}
        <span class="uid">${esc(state.user.uid)}</span>
        <button class="btn sm" data-copy-uid="${esc(state.user.uid)}">UID kopyala</button></div>
      <div class="quick" style="margin-top:.8rem">
        <button class="btn sm" data-sec="mod">Moderasyon</button>
        <button class="btn sm" data-sec="users">Üyeler</button>
        <button class="btn sm" data-sec="pages">Teknoloji sayfası</button>
        <button class="btn sm" data-sec="settings">Site ayarları</button>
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
        <div class="acts"><a class="btn sm ghost" href="index.html#/konu/${encodeURIComponent(t.id)}" target="_blank" rel="noopener">Aç</a></div></div>`).join("") || `<p class="mini-empty">Henüz konu yok.</p>`}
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
      await backend.createTopic({ catId: "duyurular", title: DA.defaults.welcome.title, body: DA.defaults.welcome.body });
      created++;
    }
    toast(created ? created + " öğe oluşturuldu." : "Her şey zaten mevcut.");
  } catch (e) {
    toast("Hata: " + (e.message || "oluşturulamadı"), true);
  } finally { btn.disabled = false; }
}

/* ==================== moderasyon ==================== */
function renderMod() {
  const list = [...state.topics].sort((a, b) => (b.lastReplyAt || 0) - (a.lastReplyAt || 0));
  content().innerHTML = `
    <div class="page-head"><div><h1>Moderasyon</h1><div class="sub">${nfmt(list.length)} konu</div></div></div>
    <div class="admin-card">
      ${list.map(t => `<div class="arow">
        <div class="main"><b>${esc(t.title)}</b>
          <small>${esc(catName(t.catId))} · ${esc(t.authorName)}${t.guest ? " (misafir)" : ""} · ${nfmt(t.replyCount)} yanıt · ${timeAgo(t.lastReplyAt)}</small></div>
        <div class="acts">
          <a class="btn sm ghost" href="index.html#/konu/${encodeURIComponent(t.id)}" target="_blank" rel="noopener">Aç</a>
          <button class="btn sm danger" data-del-topic="${esc(t.id)}" data-title="${esc(t.title)}">Sil</button>
        </div></div>`).join("") || `<p class="mini-empty">Konu yok.</p>`}
    </div>`;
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
  return `<div class="arow user-row" data-name="${esc((u.name || "").toLowerCase())}" data-uid="${esc(u.uid)}">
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
      <a class="btn sm ghost" href="index.html#/uye/${encodeURIComponent(u.uid)}" target="_blank" rel="noopener">Profil</a>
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
  content().innerHTML = `
    <div class="page-head">
      <div><h1>Üyeler</h1><div class="sub">${nfmt(state.users.length)} üye · ${nfmt(state.admins.length)} yönetici · ${nfmt(state.mods.length)} moderatör · ${nfmt(activeBans.length)} aktif ban</div></div>
      <div class="search users-search"><input id="userSearch" placeholder="Ad veya UID ara..." autocomplete="off"></div>
    </div>
    <div class="admin-card">
      <h2>Kullanıcılar</h2>
      <div id="userRows">${state.users.map(userRowHtml).join("") || `<p class="mini-empty">Üye yok.</p>`}</div>
    </div>
    ${state.bans.length ? `<div class="admin-card"><h2>Ban kayıtları</h2>${state.bans.map(banRowHtml).join("")}</div>` : ""}
    ${state.mode === "demo" ? `<p class="mini-empty" style="text-align:left">Demo modunda roller yalnızca bu tarayıcıda saklanır. Demo yöneticisi <b>admin@demo.local</b> hesabıdır; diğer e-posta hesapları üye olarak başlar. Misafir hesaplara rol verilemez. Ban işlemleri demo modda da çalışır.</p>` : ""}`;

  const search = document.getElementById("userSearch");
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    document.querySelectorAll("#userRows .user-row").forEach(row => {
      row.hidden = !!q && !row.dataset.name.includes(q) && !row.dataset.uid.toLowerCase().includes(q);
    });
  });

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
  content().querySelectorAll("[data-role]").forEach(sel => {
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
  const close = () => wrap.remove();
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
      try { await backend.saveCategory({ id, name, desc, order }); toast("Kaydedildi."); renderSection(); }
      catch (e) { toast(e.message || "Kaydedilemedi.", true); }
    };
    row.querySelector("[data-del-cat]").onclick = async () => {
      const used = state.topics.filter(t => t.catId === id).length;
      if (used) return toast(`Bu bölümde ${used} konu var; önce konuları taşı ya da sil.`, true);
      if (!confirm(`"${id}" bölümü silinsin mi?`)) return;
      try { await backend.deleteCategory(id); toast("Bölüm silindi."); renderSection(); }
      catch (e) { toast(e.message || "Silinemedi.", true); }
    };
  });

  document.getElementById("ncAdd").onclick = async () => {
    const name = document.getElementById("ncName").value.trim();
    const desc = document.getElementById("ncDesc").value.trim();
    const order = Number(document.getElementById("ncOrder").value) || state.cats.length + 1;
    if (!name) return toast("Bölüm adı gerekli.", true);
    try { await backend.saveCategory({ name, desc, order }); toast("Bölüm eklendi."); renderSection(); }
    catch (e) { toast(e.message || "Eklenemedi.", true); }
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
          <a class="btn sm ghost" href="index.html#/sayfa/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Aç</a>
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

/* ==================== site ayarları ==================== */
async function renderSettings() {
  let cfg = {};
  try { cfg = await backend.getConfig(); } catch {}
  content().innerHTML = `
    <div class="page-head"><div><h1>Site ayarları</h1><div class="sub">Forumun adı ve açıklaması</div></div></div>
    <div class="admin-card" style="max-width:42rem">
      <div class="form">
        <div class="field"><label>Site adı</label><input id="sTitle" value="${esc(cfg.title || DA.defaults.site.title)}" maxlength="30"></div>
        <div class="field"><label>Açıklama</label><input id="sDesc" value="${esc(cfg.description || DA.defaults.site.description)}" maxlength="160"></div>
        <div class="kv" style="display:block">Tema renkleri <code>style.css</code> içindeki <code>:root</code> değişkenlerinden ayarlanır (mor–siyah varsayılan).</div>
        <div><button class="btn primary" id="sSave">Kaydet</button></div>
      </div>
    </div>`;
  document.getElementById("sSave").onclick = async () => {
    const title = document.getElementById("sTitle").value.trim() || DA.defaults.site.title;
    const description = document.getElementById("sDesc").value.trim();
    try { await backend.saveConfig({ title, description }); toast("Ayarlar kaydedildi."); }
    catch (e) { toast(e.message || "Kaydedilemedi.", true); }
  };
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
        await backend.createTopic({ catId: cat.id, title: p.title, body: md });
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
    try {
      await backend.getConfig();
      out.textContent = "Başarılı: Firestore okunabiliyor (config/site).";
    } catch (e) {
      out.textContent = "Hata: " + DA.helpers.authErrMsg(e) + (e && e.code ? " [" + e.code + "]" : "");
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
