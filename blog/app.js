"use strict";
/* DonanımAvcısı — forum ön yüzü */
const { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt } = DA.helpers;

const app = document.getElementById("app");
const qInput = document.getElementById("q");
const authbox = document.getElementById("authbox");
const modal = document.getElementById("modal");

const SITE = { ...DA.defaults.site };

let backend = null;
const state = {
  user: null,
  isAdmin: false,
  mode: "demo",
  cats: [],
  topics: [],
  topic: null,
  replies: [],
  authTab: "login",
  authErr: "",
  pendingNew: null,
  draft: { title: "", body: "", catId: "", reply: "", replyTopic: "" }
};
let ready = false;
let currentView = { name: "home" };
let replyUnsub = null;
let replyTopicId = null;
let toastTimer = null;

/* ==================== yardımcılar ==================== */
const catName = id => (state.cats.find(c => c.id === id) || {}).name || "Bilinmeyen bölüm";
const topicsByCat = id => state.topics.filter(t => t.catId === id);
const sumReplies = list => list.reduce((a, t) => a + (t.replyCount || 0), 0);
const totalReplies = () => sumReplies(state.topics);
const avatar = name => `<span class="avatar" style="--c:${avatarColor(name)}">${esc(initials(name))}</span>`;
const emptyBox = text => `<p class="empty">${esc(text)}</p>`;
const notFound = msg => `<div class="page-card"><p class="empty">${esc(msg)} <a href="#/" style="color:var(--link)">Ana sayfaya dön</a></p></div>`;
const crumbs = parts => `<div class="crumb"><a href="#/">Forum</a>${parts.map(p => `<span>›</span>${p}`).join("")}</div>`;

function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.className = "toast show" + (err ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = "toast"; }, 3800);
}

function applySite() {
  document.title = SITE.title + " — Teknoloji Forumu";
  const brand = document.querySelector(".brand");
  if (brand) {
    const logo = '<img class="brand-logo" src="images/logo.png" alt="">';
    const words = String(SITE.title).trim().split(" ");
    if (words.length > 1) {
      const last = words.pop();
      brand.innerHTML = logo + esc(words.join(" ")) + ' <span>' + esc(last) + "</span>";
    } else {
      brand.innerHTML = logo + esc(SITE.title);
    }
  }
  const meta = document.querySelector('meta[name="description"]');
  if (meta && SITE.description) meta.content = SITE.description;
  renderFoot();
}

function renderFoot() {
  const foot = document.getElementById("foot");
  if (!foot) return;
  foot.innerHTML = `<div class="row">
    <span><b>${esc(SITE.title)}</b> — herkesin paylaştığı teknoloji topluluğu</span>
    <span class="grow"></span>
    ${state.isAdmin ? `<a href="admin.html">Yönetim paneli</a>` : `<a href="admin.html">Yönetim</a>`}
    <span>© ${new Date().getFullYear()}</span>
  </div>`;
}

function renderAuthBox() {
  if (!state.user) {
    authbox.innerHTML = `<button class="btn ghost sm" data-act="open-auth">Giriş / Kayıt</button>`;
    return;
  }
  const role = state.user.guest ? "Misafir" : "Üye";
  authbox.innerHTML = `<div class="userchip">${avatar(state.user.name)}<span><b>${esc(state.user.name)}</b><small>${role}${state.isAdmin ? " · Yönetici" : ""}</small></span></div>` +
    `<button class="btn ghost sm" data-act="logout">Çıkış</button>`;
}

/* ==================== başlangıç ==================== */
async function boot() {
  app.innerHTML = `<p class="skeleton">Forum yükleniyor…</p>`;
  try {
    backend = await DA.createBackend();
  } catch (e) {
    app.innerHTML = `<div class="page-card"><h1>Bağlantı kurulamadı</h1><p class="empty">${esc(e.message || "Bilinmeyen hata")}</p></div>`;
    return;
  }
  state.mode = backend.mode;

  backend.watchConfig(c => { Object.assign(SITE, c || {}); applySite(); });
  backend.watchCategories(list => { state.cats = list || []; refresh("cats"); });
  backend.watchTopics(list => { state.topics = list || []; refresh("topics"); });
  backend.onAuth(async u => {
    state.user = u;
    state.isAdmin = false;
    renderAuthBox();
    if (u) state.isAdmin = await backend.isAdmin();
    renderAuthBox();
    renderFoot();
    refresh("auth");
  });

  ready = true;
  route(true);
}

/* ==================== yönlendirme ==================== */
function route(scroll) {
  if (!ready) return;
  const hash = location.hash.replace(/^#\/?/, "");
  const parts = hash.split("/").map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  const seg = parts[0] || "";

  if (seg !== "konu" && replyUnsub) {
    replyUnsub();
    replyUnsub = null;
    replyTopicId = null;
  }

  if (scroll) window.scrollTo(0, 0);
  document.querySelectorAll("#nav a").forEach(a => a.classList.remove("on"));

  if (!seg) { currentView = { name: "home" }; return renderHome(); }
  if (seg === "kategori") { currentView = { name: "category", id: parts[1] }; return renderCategory(parts[1]); }
  if (seg === "konu") { currentView = { name: "topic", id: parts[1] }; return renderTopic(parts[1]); }
  if (seg === "yeni") { currentView = { name: "new", catId: parts[1] || "" }; return renderNew(parts[1] || ""); }
  if (seg === "sayfa") {
    document.querySelector('#nav a[data-nav="teknoloji"]')?.classList.add("on");
    currentView = { name: "page", slug: parts[1] || "teknoloji" };
    return renderPageView(parts[1] || "teknoloji");
  }
  if (seg === "ara") { currentView = { name: "search", term: parts.slice(1).join("/") }; qInput.value = currentView.term; return renderSearch(currentView.term); }
  currentView = { name: "home" };
  renderHome();
}

function refresh(kind) {
  if (!ready) return;
  const v = currentView.name;
  if (v === "topic" && (kind === "topics" || kind === "cats")) return;
  if (v === "new" && kind === "topics") return;
  renderCurrent();
}

function renderCurrent() {
  switch (currentView.name) {
    case "category": return renderCategory(currentView.id);
    case "topic": return renderTopic(currentView.id, true);
    case "new": return renderNew(currentView.catId);
    case "page": return renderPageView(currentView.slug);
    case "search": return renderSearch(currentView.term);
    default: return renderHome();
  }
}

/* ==================== görünümler ==================== */
const topicRow = t => `<a class="topic-row" href="#/konu/${encodeURIComponent(t.id)}">
  ${avatar(t.authorName)}
  <span class="topic-main"><b>${esc(t.title)}</b><small>${esc(catName(t.catId))} · ${esc(t.authorName)} · ${timeAgo(t.createdAt)}</small></span>
  <span class="topic-stats"><span class="n"><b>${nfmt(t.replyCount)}</b>yanıt</span><span class="when">${timeAgo(t.lastReplyAt)}</span></span>
</a>`;

function demoBanner() {
  if (state.mode !== "demo") return "";
  return `<div class="demo-banner"><span>⚙️</span><div><b>Demo modu:</b> Firebase henüz bağlanmadı; konular yalnızca bu tarayıcıda saklanıyor. Gerçek paylaşım için <code>firebase-config.json</code> dosyasını doldur (README'de adımlar var).</div></div>`;
}

function renderHome() {
  const cats = state.cats;
  const latest = state.topics.slice(0, 8);
  const catCards = cats.map(c => {
    const ts = topicsByCat(c.id);
    const last = ts[0];
    return `<a class="cat-card" href="#/kategori/${encodeURIComponent(c.id)}">
      <span class="cat-ico" style="--c:${avatarColor(c.name)}">${esc(initials(c.name))}</span>
      <span class="cat-main"><b>${esc(c.name)}</b><small>${esc(c.desc || "")}</small></span>
      <span class="cat-stats"><b>${nfmt(ts.length)}</b> konu · <b>${nfmt(sumReplies(ts))}</b> mesaj</span>
      <span class="cat-last">${last ? `<small>${esc(last.title)}</small><small>${esc(last.authorName)} · ${timeAgo(last.lastReplyAt)}</small>` : `<small>Henüz konu yok</small>`}</span>
    </a>`;
  }).join("");

  app.innerHTML = `
  <section class="hero">
    <div class="hero-txt">
      <h1>${esc(SITE.title)} <span>Forum</span></h1>
      <p>${esc(SITE.description)} Giriş yap ya da misafir olarak katıl; herkes konu açabilir.</p>
      <div class="hero-actions">
        <button class="btn primary" data-act="new-topic">+ Konu aç</button>
        <a class="btn ghost" href="#/sayfa/teknoloji">Teknoloji sayfası</a>
      </div>
    </div>
    <div class="hero-stats">
      <div><b>${nfmt(state.topics.length)}</b><span>konu</span></div>
      <div><b>${nfmt(totalReplies())}</b><span>mesaj</span></div>
      <div><b>${nfmt(cats.length)}</b><span>bölüm</span></div>
    </div>
  </section>
  ${demoBanner()}
  <section class="block">
    <div class="block-head"><h2>Bölümler</h2><span style="font-size:.78rem;color:var(--muted)">${nfmt(cats.length)} bölüm</span></div>
    ${catCards || emptyBox("Henüz bölüm yok. Yönetici panelinden bölüm ekleyin.")}
  </section>
  <section class="block">
    <div class="block-head"><h2>Son konular</h2><a href="#/" data-act="reload">Yenile</a></div>
    ${latest.map(topicRow).join("") || emptyBox("Henüz konu yok. İlk konuyu sen aç!")}
  </section>`;
  renderFoot();
}

function renderCategory(id) {
  const c = state.cats.find(x => x.id === id);
  if (!c) { app.innerHTML = notFound("Bölüm bulunamadı."); renderFoot(); return; }
  const ts = topicsByCat(id);
  app.innerHTML = `${crumbs([esc(c.name)])}
  <div class="page-head">
    <div><h1>${esc(c.name)}</h1><div class="sub">${esc(c.desc || "")} · ${nfmt(ts.length)} konu · ${nfmt(sumReplies(ts))} mesaj</div></div>
    <button class="btn primary" data-act="new-topic-cat" data-cat="${esc(c.id)}">+ Yeni konu</button>
  </div>
  <section class="block">${ts.map(topicRow).join("") || emptyBox("Bu bölümde henüz konu yok. İlk konuyu sen aç!")}</section>`;
  renderFoot();
}

async function renderTopic(id, reuse = false) {
  if (!reuse || !state.topic || state.topic.id !== id) {
    app.innerHTML = `<p class="skeleton">Konu yükleniyor…</p>`;
    let t = null;
    try { t = await backend.getTopic(id); } catch {}
    if (currentView.name !== "topic" || currentView.id !== id) return;
    if (!t) { app.innerHTML = notFound("Konu bulunamadı ya da silinmiş."); renderFoot(); return; }
    state.topic = t;
    if (replyTopicId !== id) {
      if (replyUnsub) replyUnsub();
      replyTopicId = id;
      state.replies = [];
      replyUnsub = backend.watchReplies(id, list => {
        state.replies = list || [];
        if (currentView.name === "topic" && currentView.id === id) updateReplyList();
      });
    }
  }
  const t = state.topic;
  if (!t) return;

  app.innerHTML = `${crumbs([`<a href="#/kategori/${encodeURIComponent(t.catId)}">${esc(catName(t.catId))}</a>`, esc(t.title)])}
  <div class="page-head">
    <div><h1 style="font-size:1.35rem">${esc(t.title)}</h1>
      <div class="sub">${esc(t.authorName)} · ${timeAgo(t.createdAt)} · <span id="replyCount">${nfmt(t.replyCount)}</span> yanıt</div></div>
    ${state.isAdmin ? `<button class="btn danger sm" data-act="del-topic" data-id="${esc(t.id)}">Konuyu sil</button>` : ""}
  </div>
  <article class="msg">
    <aside class="msg-side">
      ${avatar(t.authorName)}
      <b>${esc(t.authorName)}</b>
      <span class="role${t.guest ? " guest" : ""}">${t.guest ? "Misafir" : "Üye"}</span>
      <small style="color:var(--muted2);font-size:.72rem">${fullDate(t.createdAt)}</small>
    </aside>
    <div class="msg-body">
      <div class="msg-meta"><span>${fullDate(t.createdAt)}</span><span class="floor">#1</span></div>
      <div class="prose">${mdToHtml(t.body)}</div>
    </div>
  </article>
  <div id="replyList">${repliesHtml()}</div>
  ${composerHtml(t)}`;
  renderFoot();
  bindComposer(t);
}

function repliesHtml() {
  if (!state.replies.length) return `<p class="empty" style="padding:1.2rem">Henüz yanıt yok. İlk yanıtı sen yaz.</p>`;
  return state.replies.map((r, i) => `<article class="msg">
    <aside class="msg-side">
      ${avatar(r.authorName)}
      <b>${esc(r.authorName)}</b>
      <span class="role${r.guest ? " guest" : ""}">${r.guest ? "Misafir" : "Üye"}</span>
      <small style="color:var(--muted2);font-size:.72rem">${fullDate(r.createdAt)}</small>
    </aside>
    <div class="msg-body">
      <div class="msg-meta">
        <span>${fullDate(r.createdAt)}</span>
        <span>
          ${state.user ? `<button class="msg-del" data-act="quote" data-id="${esc(r.id)}">Alıntıla</button>` : ""}
          ${state.isAdmin ? `<button class="msg-del" data-act="del-reply" data-id="${esc(r.id)}">Sil</button>` : ""}
          <span class="floor" style="margin-left:.6rem">#${i + 2}</span>
        </span>
      </div>
      <div class="prose">${mdToHtml(r.body)}</div>
    </div>
  </article>`).join("");
}

function updateReplyList() {
  const box = document.getElementById("replyList");
  if (box) box.innerHTML = repliesHtml();
  const count = document.getElementById("replyCount");
  if (count && state.topic) count.textContent = nfmt(state.topic.replyCount);
}

function composerHtml(t) {
  if (!state.user) {
    return `<div class="composer login-cta">
      <h3>Yanıt yaz</h3>
      <p>Yanıtlamak için giriş yap ya da misafir olarak devam et.</p>
      <button class="btn primary" data-act="open-auth">Giriş yap / Misafir</button>
    </div>`;
  }
  const val = state.draft.replyTopic === t.id ? state.draft.reply : "";
  return `<form class="composer" id="replyForm">
    <h3>Yanıt yaz</h3>
    <textarea id="replyBody" placeholder="Yanıtını buraya yaz... (Markdown destekli)">${esc(val)}</textarea>
    <div class="row"><span class="hint">${esc(state.user.name)} olarak yazıyorsun · Markdown desteklenir</span>
      <button class="btn primary" type="submit">Yanıtla</button></div>
  </form>`;
}

function bindComposer(t) {
  const form = document.getElementById("replyForm");
  if (!form) return;
  const ta = document.getElementById("replyBody");
  ta.addEventListener("input", () => { state.draft.reply = ta.value; state.draft.replyTopic = t.id; });
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const body = ta.value.trim();
    if (body.length < 2) return toast("Yanıt çok kısa.", true);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await backend.createReply(t.id, body);
      state.draft.reply = "";
      state.draft.replyTopic = "";
      ta.value = "";
      toast("Yanıt eklendi.");
    } catch (e) {
      toast(e.message || "Yanıt gönderilemedi.", true);
    } finally {
      btn.disabled = false;
    }
  });
}

function renderNew(catId) {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Yeni konu aç</h1><p>Konu açmak için giriş yap ya da misafir olarak devam et.</p><button class="btn primary" data-act="open-auth">Giriş yap / Misafir</button></div>`;
    renderFoot();
    return;
  }
  if (!state.cats.length) {
    app.innerHTML = notFound("Henüz bölüm yok. Yönetici panelinden bir bölüm eklenmeli.");
    renderFoot();
    return;
  }
  const sel = state.draft.catId || (state.cats.find(c => c.id === catId) ? catId : "") || state.cats[0].id;
  state.draft.catId = sel;
  app.innerHTML = `${crumbs([`<a href="#/">Yeni konu</a>`])}
  <div class="page-card" style="max-width:48rem">
    <h1 style="font-size:1.35rem;margin:0 0 1rem">Yeni konu</h1>
    <form class="form" id="newForm">
      <div class="field"><label for="ntTitle">Başlık</label>
        <input id="ntTitle" maxlength="140" value="${esc(state.draft.title)}" placeholder="Konuyu kısaca anlat" required></div>
      <div class="field"><label for="ntCat">Bölüm</label>
        <select id="ntCat">${state.cats.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="ntBody">Mesaj</label>
        <textarea id="ntBody" placeholder="Konunun detayını yaz... (Markdown destekli)">${esc(state.draft.body)}</textarea></div>
      <div class="row" style="display:flex;justify-content:space-between;align-items:center;gap:.8rem;flex-wrap:wrap">
        <span class="hint" style="font-size:.78rem;color:var(--muted2)">${esc(state.user.name)} olarak paylaşılacak</span>
        <button class="btn primary" type="submit">Konuyu yayınla</button>
      </div>
    </form>
  </div>`;
  bindNewForm();
  renderFoot();
}

function bindNewForm() {
  const title = document.getElementById("ntTitle");
  const cat = document.getElementById("ntCat");
  const body = document.getElementById("ntBody");
  title.addEventListener("input", () => { state.draft.title = title.value; });
  cat.addEventListener("change", () => { state.draft.catId = cat.value; });
  body.addEventListener("input", () => { state.draft.body = body.value; });

  document.getElementById("newForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const t = title.value.trim();
    const b = body.value.trim();
    if (t.length < 5) return toast("Başlık en az 5 karakter olmalı.", true);
    if (b.length < 10) return toast("Mesaj en az 10 karakter olmalı.", true);
    if (!state.cats.some(c => c.id === cat.value)) return toast("Geçerli bir bölüm seç.", true);
    const btn = ev.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const id = await backend.createTopic({ catId: cat.value, title: t, body: b });
      state.draft.title = "";
      state.draft.body = "";
      state.draft.catId = "";
      toast("Konun yayınlandı!");
      location.hash = "#/konu/" + encodeURIComponent(id);
    } catch (e) {
      toast(e.message || "Konu açılamadı.", true);
    } finally {
      btn.disabled = false;
    }
  });
}

async function renderPageView(slug) {
  app.innerHTML = `<p class="skeleton">Sayfa yükleniyor…</p>`;
  let p = null;
  try { p = await backend.getPage(slug); } catch {}
  if (currentView.name !== "page" || currentView.slug !== slug) return;
  if (!p) {
    app.innerHTML = `${crumbs([esc(slug)])}
      <div class="page-card"><h1 style="font-size:1.4rem">${esc(slug)}</h1>
      <p class="empty">Bu sayfa henüz hazırlanmadı.${state.isAdmin ? ' <a href="admin.html" style="color:var(--link)">Panelden ekle</a>.' : ""}</p></div>`;
    renderFoot();
    return;
  }
  app.innerHTML = `${crumbs([esc(p.title || slug)])}
  <div class="page-head">
    <div><h1>${esc(p.title || slug)}</h1><div class="sub">${p.updatedAt ? "Son güncelleme: " + timeAgo(p.updatedAt) : ""}</div></div>
    ${state.isAdmin ? `<a class="btn ghost sm" href="admin.html">Düzenle</a>` : ""}
  </div>
  <div class="page-card"><div class="prose">${mdToHtml(p.body)}</div></div>`;
  renderFoot();
}

function renderSearch(term) {
  const q = String(term || "").toLowerCase();
  const hit = state.topics.filter(t => (t.title + " " + t.body + " " + t.authorName).toLowerCase().includes(q));
  app.innerHTML = `${crumbs(["Arama"])}
  <div class="page-head"><div><h1>“${esc(term)}” için sonuçlar</h1><div class="sub">${nfmt(hit.length)} konu bulundu</div></div></div>
  <section class="block">${hit.map(topicRow).join("") || emptyBox("Sonuç bulunamadı.")}</section>`;
  renderFoot();
}

/* ==================== giriş / kayıt / misafir ==================== */
const authErrMsg = e => {
  const map = {
    "auth/invalid-email": "E-posta adresi geçersiz.",
    "auth/user-not-found": "Bu e-posta ile kayıtlı hesap yok.",
    "auth/wrong-password": "Şifre hatalı.",
    "auth/invalid-credential": "E-posta veya şifre hatalı.",
    "auth/email-already-in-use": "Bu e-posta zaten kayıtlı. Giriş yapmayı dene.",
    "auth/weak-password": "Şifre en az 6 karakter olmalı.",
    "auth/operation-not-allowed": "Bu giriş yöntemi Firebase'de etkin değil (Authentication → Sign-in method).",
    "auth/too-many-requests": "Çok fazla deneme yapıldı; biraz sonra tekrar dene.",
    "auth/network-request-failed": "Ağ hatası. İnternet bağlantını kontrol et."
  };
  return map[e && e.code] || (e && e.message) || "Bir hata oluştu.";
};

function openAuth(tab) {
  state.authTab = tab || "login";
  state.authErr = "";
  renderModal();
  modal.hidden = false;
  const first = modal.querySelector("input");
  if (first) setTimeout(() => first.focus(), 60);
}

function closeAuth() {
  modal.hidden = true;
  modal.innerHTML = "";
}

function renderModal() {
  const t = state.authTab;
  modal.innerHTML = `<div class="modal-card">
    <button class="modal-x" data-act="close-auth" aria-label="Kapat">×</button>
    <img class="modal-logo" src="images/logo.png" alt="DonanımAvcısı">
    <h2>${t === "guest" ? "Misafir olarak devam et" : t === "register" ? "Kayıt ol" : "Giriş yap"}</h2>
    <div class="tabs">
      <button type="button" data-tab="login" class="${t === "login" ? "on" : ""}">Giriş</button>
      <button type="button" data-tab="register" class="${t === "register" ? "on" : ""}">Kayıt</button>
      <button type="button" data-tab="guest" class="${t === "guest" ? "on" : ""}">Misafir</button>
    </div>
    <form class="form" id="authForm">
      ${t !== "login" ? `<div class="field"><label>${t === "guest" ? "Takma ad" : "Kullanıcı adı"}</label><input id="aName" maxlength="24" placeholder="Görünecek ad" required></div>` : ""}
      ${t !== "guest" ? `<div class="field"><label>E-posta</label><input id="aEmail" type="email" placeholder="ornek@mail.com" required></div>` : ""}
      ${t !== "guest" ? `<div class="field"><label>Şifre</label><input id="aPass" type="password" placeholder="En az 6 karakter" required></div>` : ""}
      <button class="btn primary" type="submit">${t === "login" ? "Giriş yap" : t === "register" ? "Hesap oluştur" : "Devam et"}</button>
      ${state.mode === "demo" ? `<p style="font-size:.76rem;color:var(--muted2);margin:.1rem 0 0">Demo modu: şifre kontrol edilmez; e-posta girişleri yönetici sayılır.</p>` : ""}
      <p class="err" id="authErr" ${state.authErr ? "" : "hidden"}>${esc(state.authErr)}</p>
    </form>
    ${t !== "guest" ? `<p class="alt">Hesap oluşturmadan yazmak ister misin? <button type="button" data-tab="guest">Misafir olarak devam et</button></p>` : `<p class="alt">Hesabın var mı? <button type="button" data-tab="login">Giriş yap</button></p>`}
  </div>`;
  modal.querySelectorAll("[data-tab]").forEach(b => {
    b.onclick = () => { state.authTab = b.dataset.tab; state.authErr = ""; renderModal(); };
  });
  document.getElementById("authForm").addEventListener("submit", onAuthSubmit);
}

async function onAuthSubmit(ev) {
  ev.preventDefault();
  const t = state.authTab;
  const errBox = document.getElementById("authErr");
  const btn = ev.target.querySelector('button[type="submit"]');
  errBox.hidden = true;
  btn.disabled = true;
  try {
    if (t === "guest") {
      const name = document.getElementById("aName").value.trim();
      if (name.length < 2) throw new Error("Takma ad en az 2 karakter olmalı.");
      await backend.guest(name);
      toast("Misafir olarak giriş yapıldı.");
    } else {
      const email = document.getElementById("aEmail").value.trim();
      const pass = document.getElementById("aPass").value;
      if (!email) throw new Error("E-posta gerekli.");
      if (t === "register") {
        const name = document.getElementById("aName").value.trim();
        if (name.length < 2) throw new Error("Kullanıcı adı en az 2 karakter olmalı.");
        if (pass.length < 6) throw new Error("Şifre en az 6 karakter olmalı.");
        await backend.register(name, email, pass);
        toast("Hesap oluşturuldu, hoş geldin!");
      } else {
        await backend.login(email, pass);
        toast("Giriş yapıldı.");
      }
    }
    closeAuth();
    if (state.pendingNew != null) {
      const c = state.pendingNew;
      state.pendingNew = null;
      location.hash = "#/yeni" + (c ? "/" + encodeURIComponent(c) : "");
    }
  } catch (e) {
    state.authErr = authErrMsg(e);
    errBox.textContent = state.authErr;
    errBox.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

function requireAuthAndGo(catId) {
  if (!state.user) {
    state.pendingNew = catId || "";
    openAuth("login");
    toast("Konu açmak için giriş yap ya da misafir olarak devam et.", true);
    return;
  }
  location.hash = "#/yeni" + (catId ? "/" + encodeURIComponent(catId) : "");
}

/* ==================== olaylar ==================== */
document.addEventListener("click", async ev => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  try {
    if (act === "open-auth") { ev.preventDefault(); openAuth(el.dataset.tab || "login"); }
    else if (act === "close-auth") { closeAuth(); }
    else if (act === "logout") { ev.preventDefault(); await backend.logout(); toast("Çıkış yapıldı."); }
    else if (act === "new-topic") { ev.preventDefault(); requireAuthAndGo(""); }
    else if (act === "new-topic-cat") { ev.preventDefault(); requireAuthAndGo(el.dataset.cat || ""); }
    else if (act === "reload") { ev.preventDefault(); location.reload(); }
    else if (act === "del-topic") {
      ev.preventDefault();
      if (!state.isAdmin) return;
      if (!confirm("Konu ve tüm yanıtları silinsin mi? Bu işlem geri alınamaz.")) return;
      await backend.deleteTopic(el.dataset.id);
      toast("Konu silindi.");
      location.hash = "#/";
    } else if (act === "del-reply") {
      ev.preventDefault();
      if (!state.isAdmin || currentView.name !== "topic") return;
      if (!confirm("Yanıt silinsin mi?")) return;
      await backend.deleteReply(currentView.id, el.dataset.id);
      toast("Yanıt silindi.");
    } else if (act === "quote") {
      ev.preventDefault();
      const r = state.replies.find(x => x.id === el.dataset.id);
      const ta = document.getElementById("replyBody");
      if (!r || !ta) return;
      const quoted = String(r.body).split("\n").slice(0, 10).map(l => "> " + l).join("\n");
      ta.value = quoted + "\n\n" + ta.value;
      state.draft.reply = ta.value;
      state.draft.replyTopic = currentView.id;
      ta.focus();
    }
  } catch (e) {
    toast(e.message || "İşlem başarısız.", true);
  }
});

modal.addEventListener("click", ev => { if (ev.target === modal) closeAuth(); });
document.addEventListener("keydown", ev => { if (ev.key === "Escape" && !modal.hidden) closeAuth(); });

document.getElementById("searchForm").addEventListener("submit", ev => {
  ev.preventDefault();
  const term = qInput.value.trim();
  if (!term) { location.hash = "#/"; return; }
  location.hash = "#/ara/" + encodeURIComponent(term);
});

addEventListener("hashchange", () => route(true));

boot();
