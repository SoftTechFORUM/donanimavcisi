"use strict";
/* DonanımAvcısı — yönetim paneli (Firebase Auth + Firestore; demo modda tarayıcı) */
const { esc, mdToHtml, avatarColor, initials, timeAgo, nfmt } = DA.helpers;

const view = document.getElementById("view");
const userbox = document.getElementById("userbox");
const modePill = document.getElementById("modePill");

let backend = null;
let toastTimer = null;

const state = {
  user: null,
  isAdmin: false,
  mode: "",
  section: "dashboard",
  cats: [],
  topics: [],
  pages: [],
  pageEdit: null
};

/* ==================== yardımcılar ==================== */
const content = () => document.getElementById("content");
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
}

function renderUserbox() {
  if (!state.user) { userbox.innerHTML = ""; return; }
  const role = state.isAdmin ? "Yönetici" : "Üye";
  userbox.innerHTML = `<div class="userchip"><span class="avatar" style="--c:${avatarColor(state.user.name)}">${esc(initials(state.user.name))}</span><span><b>${esc(state.user.name)}</b><small>${role}</small></span></div><button class="btn ghost sm" id="adminLogout">Çıkış</button>`;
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
    state.isAdmin = false;
    renderUserbox();
    if (u) state.isAdmin = await backend.isAdmin();
    renderUserbox();
    if (u && state.isAdmin) {
      state.section = state.section || "dashboard";
      renderShell();
    } else if (u) {
      renderDenied();
    } else {
      renderLogin();
    }
  });
}

function refreshIfAdmin() {
  if (!state.isAdmin) return;
  if (!content()) { renderShell(); return; }
  const sec = state.section;
  if (sec === "settings" || sec === "import" || sec === "cats") return;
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
      <p style="font-size:.78rem;color:var(--muted2);margin:.5rem 0 0">Demo modu: şifre kontrol edilmez, e-posta girişi yönetici sayılır.</p>` : ""}
    <details class="help"><summary>Yönetici yetkisi nasıl verilir?</summary>
      <ol>
        <li>Sitede e-posta + şifre ile hesap oluştur.</li>
        <li>Bu sayfada o hesapla giriş yap; ekran sana <b>UID</b> gösterecek.</li>
        <li>Firestore → <b>admins</b> koleksiyonu → belge kimliği = UID.</li>
        <li>Sayfayı yenile; panel açılır.</li>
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
      errBox.textContent = e.message || "Giriş başarısız.";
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
  const cfg = await DA.loadConfig();
  const configured = DA.configured(cfg);
  content().innerHTML = `
    <div class="page-head"><div><h1>Kurulum</h1><div class="sub">Firebase bağlantısı ve yönetici yetkisi</div></div></div>
    <div class="admin-card">
      <h2>Durum</h2>
      <div class="kv">Veri kaynağı: <b>${state.mode === "demo" ? "Demo (yalnızca bu tarayıcı)" : "Firebase"}</b></div>
      <div class="kv" style="margin-top:.5rem">firebase-config.json: <b>${configured ? "dolu görünüyor" : "boş / eksik"}</b></div>
      <div class="kv" style="margin-top:.5rem">Yönetici UID: <span class="uid">${esc(state.user.uid)}</span>
        <button class="btn sm" data-copy-uid="${esc(state.user.uid)}">Kopyala</button></div>
    </div>
    <div class="admin-card">
      <h2>Firebase kurulumu</h2>
      <ol class="steps">
        <li>console.firebase.google.com → yeni proje.</li>
        <li>Authentication → Sign-in method → <b>Email/Password</b> ve <b>Anonymous</b> etkinleştir.</li>
        <li>Firestore Database → oluştur (production mode) → Rules sekmesine depodaki <b>firebase-rules.txt</b> içeriğini yapıştır.</li>
        <li>Project settings → Web uygulaması ekle → config değerlerini <b>firebase-config.json</b> dosyasına yaz.</li>
        <li>Bu hesabın UID'sini Firestore → <b>admins</b> koleksiyonuna belge kimliği olarak ekle.</li>
        <li>Genel bakış → “Varsayılan içeriği oluştur”.</li>
      </ol>
    </div>
    <div class="admin-card">
      <h2>Notlar</h2>
      <ul class="steps">
        <li>Yazılar Markdown destekler; görseller bağlantı ile eklenir (dosya yükleme yok).</li>
        <li>Firebase web config anahtarı herkese açık olabilir; güvenlik Firestore kurallarıyla sağlanır.</li>
        <li>Yönetici olmayan hesaplar yalnızca konu/yanıt yazabilir, silemez.</li>
      </ul>
    </div>`;
  content().querySelectorAll("[data-copy-uid]").forEach(b => b.onclick = () => copyText(b.dataset.copyUid));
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
