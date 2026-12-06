"use strict";
/* DonanımAvcısı — forum ön yüzü */
const { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, httpUrl, imgSrc } = DA.helpers;

// Uzun basma / sağ tık menüsü uygulamadan dışarı çıkış yolu açıyordu; form alanları hariç engelle
document.addEventListener("contextmenu", (e) => {
  if (e.target.closest("input, textarea, [contenteditable='true']")) return;
  e.preventDefault();
});
document.addEventListener("dragstart", (e) => {
  if (e.target.closest("a, img")) e.preventDefault();
});

const app = document.getElementById("app");
const qInput = document.getElementById("q");
const authbox = document.getElementById("authbox");
const modal = document.getElementById("modal");
const banners = document.getElementById("banners");

const SITE = { ...DA.defaults.site };

let backend = null;
const state = {
  user: null,
  profile: null,
  ban: null,
  isAdmin: false,
  admins: [],
  mods: [],
  mode: "demo",
  initError: "",
  configIncomplete: false,
  cats: [],
  topics: [],
  topic: null,
  replies: [],
  profiles: {},
  members: [],
  memberCount: 0,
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
const banActive = b => !!b && (!b.until || Number(b.until) > Date.now());
const isBanned = () => banActive(state.ban);
const myProfile = () => state.profile || (state.user ? { name: state.user.name, avatar: "" } : null);
const profileOf = uid => state.profiles[uid] || null;
const isAdminUid = uid => !!(uid && state.admins.includes(uid));
const isModUid = uid => !!(uid && state.mods.includes(uid));
const canModerate = () => !isBanned() && (state.isAdmin || !!(state.user && isModUid(state.user.uid)));
const myRoleLabel = () => {
  if (!state.user) return "";
  if (state.isAdmin) return "Yönetici";
  if (isModUid(state.user.uid)) return "Moderatör";
  return state.user.guest ? "Misafir" : "Üye";
};

const avatar = (name, url) => {
  const src = imgSrc(url);
  return `<span class="avatar" style="--c:${avatarColor(name)}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${esc(initials(name))}</span>`;
};
const roleInfo = (uid, guest) => {
  if (isAdminUid(uid)) return { label: "Yönetici", cls: " admin" };
  if (isModUid(uid)) return { label: "Moderatör", cls: " mod" };
  if (guest) return { label: "Misafir", cls: " guest" };
  return { label: "Üye", cls: "" };
};
const authorLink = (uid, name) => uid
  ? `<a class="author-link" href="#/uye/${encodeURIComponent(uid)}">${esc(name)}</a>`
  : esc(name);
const msgSide = (uid, name, guest, date, fallbackName) => {
  const p = profileOf(uid) || {};
  const shown = p.name || name || fallbackName || "Üye";
  const role = roleInfo(uid, guest || p.guest);
  return `<aside class="msg-side">
    ${avatar(shown, p.avatar)}
    <b>${authorLink(uid, shown)}</b>
    <span class="role${role.cls}">${role.label}</span>
    <small class="msg-date">${fullDate(date)}</small>
  </aside>`;
};
const sigHtml = uid => {
  const p = profileOf(uid) || {};
  return p.signature ? `<div class="sig">${mdToHtml(p.signature)}</div>` : "";
};
const emptyBox = text => `<p class="empty">${esc(text)}</p>`;
const notFound = msg => `<div class="page-card"><p class="empty">${esc(msg)} <a href="#/" style="color:var(--link)">Ana sayfaya dön</a></p></div>`;
const crumbs = parts => `<div class="crumb"><a href="#/">Forum</a>${parts.map(p => `<span>›</span>${p}`).join("")}</div>`;
const joinDate = ts => ts ? new Date(Number(ts)).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "—";

function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.className = "toast show" + (err ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = "toast"; }, 3800);
}

async function ensureProfiles(uids) {
  const list = [...new Set((uids || []).filter(Boolean))];
  const missing = list.filter(u => !state.profiles[u]);
  if (!missing.length) return false;
  try {
    const map = await backend.getProfiles(missing);
    Object.assign(state.profiles, map || {});
    if (state.user && state.profile) state.profiles[state.user.uid] = state.profile;
    return true;
  } catch { return false; }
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
    <a href="#/uyeler">Üyeler</a>
    ${state.user ? `<a href="#/ayarlar">Hesabım</a>` : ""}
    ${state.isAdmin ? `<a href="admin.html">Yönetim paneli</a>` : `<a href="admin.html">Yönetim</a>`}
    <a href="donanimavcisi.apk" download>Android uygulaması</a>
    <span>© ${new Date().getFullYear()}</span>
  </div>`;
}

function renderAuthBox() {
  if (!state.user) {
    authbox.innerHTML = `<button class="btn ghost sm" data-act="open-auth">Giriş / Kayıt</button>`;
    return;
  }
  const p = myProfile();
  const role = isBanned() ? "Banlı" : myRoleLabel();
  authbox.innerHTML = `<a class="userchip" href="#/uye/${encodeURIComponent(state.user.uid)}" title="Profilim">${avatar(p.name, p.avatar)}<span><b>${esc(p.name)}</b><small>${role}</small></span></a>` +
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
  state.initError = backend.initError || "";
  state.configIncomplete = !!backend.configIncomplete;
  renderBanners();

  backend.watchConfig(c => { Object.assign(SITE, c || {}); applySite(); });
  backend.watchCategories(list => { state.cats = list || []; refresh("cats"); });
  backend.watchTopics(list => {
    state.topics = list || [];
    ensureProfiles(state.topics.slice(0, 20).map(t => t.authorUid))
      .then(changed => { if (changed) refresh("profiles"); });
    refresh("topics");
  });
  backend.listUsers()
    .then(list => {
      state.memberCount = (list || []).length;
      if (ready && currentView.name === "home") renderHome();
    })
    .catch(() => {});

  backend.onAuth(async u => {
    state.user = u;
    state.profile = null;
    state.ban = null;
    state.isAdmin = false;
    state.mods = [];
    state.profiles = {};
    renderAuthBox();
    if (u) {
      try { state.profile = await backend.getProfile(u.uid); } catch {}
      if (state.profile) state.profiles[u.uid] = state.profile;
      try {
        const ban = await backend.getBan(u.uid);
        state.ban = banActive(ban) ? ban : null;
      } catch { state.ban = null; }
      try { state.isAdmin = await backend.isAdmin(); } catch {}
    }
    try {
      const [admins, mods] = await Promise.all([backend.listAdmins(), backend.listMods()]);
      state.admins = admins || [];
      state.mods = mods || [];
    } catch { state.admins = []; state.mods = []; }
    renderAuthBox();
    renderBanners();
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
  if (seg === "uyeler") {
    document.querySelector('#nav a[data-nav="uyeler"]')?.classList.add("on");
    currentView = { name: "members" };
    return renderMembers();
  }
  if (seg === "uye") { currentView = { name: "profile", uid: parts[1] || "" }; return renderProfile(parts[1] || ""); }
  if (seg === "ayarlar") { currentView = { name: "settings" }; return renderSettings(); }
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
  if (v === "topic" && (kind === "topics" || kind === "cats" || kind === "profiles")) return;
  if (v === "new" && (kind === "topics" || kind === "profiles")) return;
  if (v === "members" && kind === "members") return;
  if (v === "settings") {
    if (!state.user) { renderCurrent(); return; }
    if (kind === "auth" && !document.getElementById("profileForm")) { renderCurrent(); return; }
    return;
  }
  renderCurrent();
}

function renderCurrent() {
  switch (currentView.name) {
    case "category": return renderCategory(currentView.id);
    case "topic": return renderTopic(currentView.id, true);
    case "new": return renderNew(currentView.catId);
    case "members": return renderMembers();
    case "profile": return renderProfile(currentView.uid);
    case "settings": return renderSettings();
    case "page": return renderPageView(currentView.slug);
    case "search": return renderSearch(currentView.term);
    default: return renderHome();
  }
}

/* ==================== görünümler ==================== */
const topicRow = t => {
  const p = state.profiles[t.authorUid] || {};
  const name = p.name || t.authorName;
  return `<a class="topic-row" href="#/konu/${encodeURIComponent(t.id)}">
    ${avatar(name, p.avatar)}
    <span class="topic-main"><b>${esc(t.title)}</b><small>${esc(catName(t.catId))} · ${esc(name)} · ${timeAgo(t.createdAt)}</small></span>
    <span class="topic-stats"><span class="n"><b>${nfmt(t.replyCount)}</b>yanıt</span><span class="when">${timeAgo(t.lastReplyAt)}</span></span>
  </a>`;
};

function demoBanner() {
  if (state.mode !== "demo") return "";
  if (state.initError) {
    return `<div class="demo-banner err-banner"><span>⚠</span><div><b>Firebase başlatılamadı:</b> ${esc(state.initError)}</div></div>`;
  }
  if (state.configIncomplete) {
    return `<div class="demo-banner"><span>⚙</span><div><b>firebase-config.json eksik:</b> <code>apiKey</code>, <code>projectId</code> ve <code>appId</code> alanlarının üçünü de doldur. Adımlar: README → Firebase kurulumu.</div></div>`;
  }
  return `<div class="demo-banner"><span>⚙</span><div><b>Demo modu:</b> Firebase henüz bağlanmadı; konular yalnızca bu tarayıcıda saklanıyor. Gerçek paylaşım için <code>firebase-config.json</code> dosyasını doldur (README'de adımlar var).</div></div>`;
}

function banBanner() {
  if (!isBanned()) return "";
  const until = state.ban.until ? fullDate(state.ban.until) : "süresiz";
  return `<div class="demo-banner ban-banner"><div>
    <b>Hesabın askıya alındı.</b>
    ${state.ban.reason ? "Sebep: " + esc(state.ban.reason) + ". " : ""}
    Bitiş: ${esc(until)}. Bu süre boyunca konu açamaz ve yanıt yazamazsın.
  </div></div>`;
}

function renderBanners() {
  if (!banners) return;
  banners.innerHTML = demoBanner() + banBanner();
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
      <div><b>${nfmt(state.memberCount)}</b><span>üye</span></div>
    </div>
  </section>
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
        if (replyTopicId !== id) return;
        state.replies = list || [];
        ensureProfiles(state.replies.map(r => r.authorUid)).then(() => {
          if (currentView.name === "topic" && currentView.id === id) updateReplyList();
        });
      });
    }
  }
  const t = state.topic;
  if (!t) return;

  await ensureProfiles([t.authorUid, ...state.replies.map(r => r.authorUid)]);
  if (currentView.name !== "topic" || currentView.id !== id) return;

  app.innerHTML = `${crumbs([`<a href="#/kategori/${encodeURIComponent(t.catId)}">${esc(catName(t.catId))}</a>`, esc(t.title)])}
  <div class="page-head">
    <div><h1 style="font-size:1.35rem">${esc(t.title)}</h1>
      <div class="sub">${authorLink(t.authorUid, (profileOf(t.authorUid) || {}).name || t.authorName)} · ${timeAgo(t.createdAt)} · <span id="replyCount">${nfmt(t.replyCount)}</span> yanıt</div></div>
    ${canModerate() ? `<button class="btn danger sm" data-act="del-topic" data-id="${esc(t.id)}">Konuyu sil</button>` : ""}
  </div>
  <article class="msg">
    ${msgSide(t.authorUid, t.authorName, t.guest, t.createdAt)}
    <div class="msg-body">
      <div class="msg-meta"><span>${fullDate(t.createdAt)}</span><span class="floor">#1</span></div>
      <div class="prose">${mdToHtml(t.body)}</div>
      ${sigHtml(t.authorUid)}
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
    ${msgSide(r.authorUid, r.authorName, r.guest, r.createdAt)}
    <div class="msg-body">
      <div class="msg-meta">
        <span>${fullDate(r.createdAt)}</span>
        <span>
          ${state.user && !isBanned() ? `<button class="msg-del" data-act="quote" data-id="${esc(r.id)}">Alıntıla</button>` : ""}
          ${canModerate() ? `<button class="msg-del" data-act="del-reply" data-id="${esc(r.id)}">Sil</button>` : ""}
          <span class="floor" style="margin-left:.6rem">#${i + 2}</span>
        </span>
      </div>
      <div class="prose">${mdToHtml(r.body)}</div>
      ${sigHtml(r.authorUid)}
    </div>
  </article>`).join("");
}

function updateReplyList() {
  const box = document.getElementById("replyList");
  if (box) box.innerHTML = repliesHtml();
  if (state.topic) state.topic.replyCount = state.replies.length;
  const count = document.getElementById("replyCount");
  if (count) count.textContent = nfmt(state.replies.length);
}

function composerHtml(t) {
  if (!state.user) {
    return `<div class="composer login-cta">
      <h3>Yanıt yaz</h3>
      <p>Yanıtlamak için giriş yap ya da misafir olarak devam et.</p>
      <button class="btn primary" data-act="open-auth">Giriş yap / Misafir</button>
    </div>`;
  }
  if (isBanned()) {
    return `<div class="composer login-cta ban-cta">
      <h3>Yanıt yazma kapalı</h3>
      <p>Hesabın askıya alındı${state.ban.reason ? ": " + esc(state.ban.reason) : "."} Banın kaldırılması için bir yöneticiyle iletişime geç.</p>
    </div>`;
  }
  const val = state.draft.replyTopic === t.id ? state.draft.reply : "";
  return `<form class="composer" id="replyForm">
    <h3>Yanıt yaz</h3>
    <textarea id="replyBody" placeholder="Yanıtını buraya yaz... (Markdown destekli)">${esc(val)}</textarea>
    <div class="row"><span class="hint">${esc((myProfile() || {}).name || state.user.name)} olarak yazıyorsun · Markdown desteklenir</span>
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
  if (isBanned()) {
    app.innerHTML = `<div class="page-card login-cta ban-cta"><h1 style="font-size:1.3rem">Konu açma kapalı</h1>
      <p>Hesabın askıya alındı${state.ban.reason ? ": " + esc(state.ban.reason) : "."} Banın kaldırılması için bir yöneticiyle iletişime geç.</p>
      <a class="btn ghost" href="#/uyeler">Üyelere göz at</a></div>`;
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
        <span class="hint" style="font-size:.78rem;color:var(--muted2)">${esc((myProfile() || {}).name || state.user.name)} olarak paylaşılacak</span>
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

/* ==================== üyeler ==================== */
function memberCards(users) {
  if (!users.length) return emptyBox("Üye bulunamadı.");
  return users.map(u => {
    const role = roleInfo(u.uid, u.guest);
    return `<a class="member-card" href="#/uye/${encodeURIComponent(u.uid)}">
      ${avatar(u.name, u.avatar)}
      <span class="member-main">
        <b>${esc(u.name)}</b>
        <small>${role.label} · ${esc(joinDate(u.createdAt))}</small>
        ${u.bio ? `<span class="member-bio">${esc(u.bio)}</span>` : ""}
      </span>
      <span class="member-stats">
        <span><b>${nfmt(u.topicCount)}</b><small>konu</small></span>
        <span><b>${nfmt(u.replyCount)}</b><small>mesaj</small></span>
      </span>
    </a>`;
  }).join("");
}

async function renderMembers() {
  app.innerHTML = `<p class="skeleton">Üyeler yükleniyor…</p>`;
  let users = [];
  try { users = await backend.listUsers(); } catch {}
  if (currentView.name !== "members") return;
  state.members = users || [];
  state.memberCount = state.members.length;
  app.innerHTML = `${crumbs(["Üyeler"])}
  <div class="page-head">
    <div><h1>Üyeler</h1><div class="sub">${nfmt(state.members.length)} kayıtlı üye · ${nfmt(state.members.filter(u => u.guest).length)} misafir</div></div>
    <div class="search" style="flex:0 1 16rem"><input id="memberSearch" placeholder="Üye ara..." autocomplete="off"></div>
  </div>
  <section class="member-grid" id="memberGrid">${memberCards(state.members)}</section>`;
  const search = document.getElementById("memberSearch");
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    const list = q
      ? state.members.filter(u => (u.name || "").toLowerCase().includes(q) || (u.uid || "").toLowerCase().includes(q))
      : state.members;
    document.getElementById("memberGrid").innerHTML = memberCards(list);
  });
  renderFoot();
}

async function renderProfile(id) {
  app.innerHTML = `<p class="skeleton">Profil yükleniyor…</p>`;
  let p = null, topics = [];
  try { p = await backend.getProfile(id); } catch {}
  try { topics = (await backend.getUserTopics(id)) || []; } catch {}
  if (currentView.name !== "profile" || currentView.uid !== id) return;
  if (!p) {
    app.innerHTML = `${crumbs([`<a href="#/uyeler">Üyeler</a>`, "Profil"])}${notFound("Üye bulunamadı.")}`;
    renderFoot();
    return;
  }
  state.profiles[id] = p;
  await ensureProfiles([id, ...topics.map(t => t.authorUid)]);
  if (currentView.name !== "profile" || currentView.uid !== id) return;
  const role = roleInfo(id, p.guest);
  const selfBan = state.user && state.user.uid === id && isBanned();
  const website = httpUrl(p.website);
  const isSelf = state.user && state.user.uid === id;
  app.innerHTML = `${crumbs([`<a href="#/uyeler">Üyeler</a>`, esc(p.name)])}
  <div class="profile-head page-card">
    <div class="profile-avatar">${avatar(p.name, p.avatar)}</div>
    <div class="profile-main">
      <h1>${esc(p.name)} <span class="badge${role.cls}">${role.label}</span>${selfBan ? `<span class="badge banned">Banlı</span>` : ""}</h1>
      <div class="profile-meta">
        <span>Katılım: ${esc(joinDate(p.createdAt))}</span>
        ${p.location ? `<span>Konum: ${esc(p.location)}</span>` : ""}
        ${website ? `<a href="${esc(website)}" target="_blank" rel="noopener noreferrer">${esc(website.replace(/^https?:\/\//i, ""))}</a>` : ""}
      </div>
      <p class="profile-bio${p.bio ? "" : " muted"}">${p.bio ? esc(p.bio) : "Henüz bir biyografi eklenmemiş."}</p>
      <div class="profile-stats">
        <div><b>${nfmt(p.topicCount)}</b><span>konu</span></div>
        <div><b>${nfmt(p.replyCount)}</b><span>mesaj</span></div>
      </div>
      ${isSelf ? `<div class="profile-actions"><a class="btn primary sm" href="#/ayarlar">Profili düzenle</a></div>` : ""}
      ${selfBan ? `<p class="ban-inline">Hesabın askıya alındı${state.ban.reason ? ": " + esc(state.ban.reason) : "."} Bitiş: ${esc(state.ban.until ? fullDate(state.ban.until) : "süresiz")}.</p>` : ""}
    </div>
  </div>
  ${p.signature ? `<div class="page-card sig-card"><h3>İmza</h3><div class="prose">${mdToHtml(p.signature)}</div></div>` : ""}
  <section class="block">
    <div class="block-head"><h2>${esc(p.name)} kullanıcısının konuları</h2><span class="sub-count">${nfmt(topics.length)} konu</span></div>
    ${topics.map(topicRow).join("") || emptyBox("Henüz konu açmamış.")}
  </section>`;
  renderFoot();
}

/* ==================== hesap ayarları ==================== */
function renderSettings() {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Hesap ayarları</h1><p>Profili düzenlemek için giriş yap.</p><button class="btn primary" data-act="open-auth">Giriş yap / Kayıt ol</button></div>`;
    renderFoot();
    return;
  }
  const p = myProfile();
  app.innerHTML = `${crumbs(["Hesap ayarları"])}
  <div class="page-head"><div><h1>Hesap ayarları</h1><div class="sub">Görünen ad, avatar, biyografi ve imza</div></div></div>
  <div class="settings-grid">
    <div class="page-card">
      <form class="form" id="profileForm">
        <div class="settings-preview">
          <span id="avPrev">${avatar(p.name, p.avatar)}</span>
          <span class="hint">Avatar, bağlantı (URL) ile eklenir. Dosya yükleme yoktur.</span>
        </div>
        <div class="form-grid">
          <div class="field"><label for="pName">Görünen ad *</label><input id="pName" maxlength="40" value="${esc(p.name || "")}" required></div>
          <div class="field"><label for="pAvatar">Avatar bağlantısı</label><input id="pAvatar" maxlength="500" value="${esc(p.avatar || "")}" placeholder="https://.../avatar.png"></div>
        </div>
        <div class="field"><label for="pBio">Biyografi</label><textarea id="pBio" maxlength="400" style="min-height:6rem" placeholder="Kendinden kısaca bahset">${esc(p.bio || "")}</textarea></div>
        <div class="form-grid">
          <div class="field"><label for="pLocation">Konum</label><input id="pLocation" maxlength="60" value="${esc(p.location || "")}" placeholder="İstanbul, Türkiye"></div>
          <div class="field"><label for="pWebsite">Web sitesi</label><input id="pWebsite" maxlength="200" value="${esc(p.website || "")}" placeholder="https://ornek.com"></div>
        </div>
        <div class="field"><label for="pSignature">İmza (mesajlarının altında görünür)</label><textarea id="pSignature" maxlength="300" style="min-height:5rem" placeholder="Kısa bir imza; Markdown desteklenir">${esc(p.signature || "")}</textarea></div>
        <div class="row" style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn primary" type="submit">Kaydet</button>
          <a class="btn ghost" href="#/uye/${encodeURIComponent(state.user.uid)}">Profili gör</a>
        </div>
      </form>
    </div>
    <div class="page-card account-card">
      <h2>Hesap</h2>
      <div class="account-row"><span>Ad</span><b>${esc(p.name)}</b></div>
      <div class="account-row"><span>Tür</span><b>${myRoleLabel()}</b></div>
      ${state.user.email ? `<div class="account-row"><span>E-posta</span><b>${esc(state.user.email)}</b></div>` : ""}
      <div class="account-row"><span>UID</span><code class="uid">${esc(state.user.uid)}</code></div>
      <div style="margin-top:.7rem"><button class="btn sm" id="copyUid">UID'yi kopyala</button></div>
      ${state.user.guest ? `<p class="hint" style="margin-top:.9rem">Misafir hesabın bu tarayıcıya bağlıdır. Kalıcı bir hesap için e-posta ile kayıt ol.</p>` : ""}
      ${isBanned() ? `<p class="ban-inline">Hesabın askıya alındı${state.ban.reason ? ": " + esc(state.ban.reason) : "."} Bitiş: ${esc(state.ban.until ? fullDate(state.ban.until) : "süresiz")}.</p>` : ""}
    </div>
  </div>`;
  renderFoot();

  const nameI = document.getElementById("pName");
  const avI = document.getElementById("pAvatar");
  const refreshAv = () => { document.getElementById("avPrev").innerHTML = avatar(nameI.value.trim() || "?", avI.value.trim()); };
  nameI.addEventListener("input", refreshAv);
  avI.addEventListener("input", refreshAv);

  document.getElementById("copyUid").onclick = async () => {
    try { await navigator.clipboard.writeText(state.user.uid); toast("UID kopyalandı."); }
    catch { toast("Kopyalanamadı; metni elle seçebilirsin.", true); }
  };

  document.getElementById("profileForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const name = nameI.value.trim();
    if (name.length < 2) return toast("Görünen ad en az 2 karakter olmalı.", true);
    let website = document.getElementById("pWebsite").value.trim();
    if (website && !/^https?:\/\//i.test(website)) website = "https://" + website;
    if (website && !httpUrl(website)) return toast("Web sitesi geçerli bir adres olmalı.", true);
    const patch = {
      name, avatar: avI.value.trim(), bio: document.getElementById("pBio").value.trim(),
      location: document.getElementById("pLocation").value.trim(), website,
      signature: document.getElementById("pSignature").value.trim()
    };
    const btn = ev.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await backend.saveProfile(patch);
      state.profile = { ...(state.profile || {}), ...patch, updatedAt: Date.now() };
      state.user.name = name;
      state.profiles[state.user.uid] = state.profile;
      renderAuthBox();
      toast("Profil güncellendi.");
    } catch (e) {
      toast(e.message || "Profil kaydedilemedi.", true);
    } finally { btn.disabled = false; }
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
const authErrMsg = e => DA.helpers.authErrMsg(e);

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
      ${t !== "login" ? `<div class="field"><label>${t === "guest" ? "Takma ad" : "Kullanıcı adı"}</label><input id="aName" maxlength="32" placeholder="Görünecek ad" required></div>` : ""}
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
  if (isBanned()) {
    toast("Hesabın askıya alındı; yeni konu açamazsın.", true);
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
      if (!canModerate()) return;
      if (!confirm("Konu ve tüm yanıtları silinsin mi? Bu işlem geri alınamaz.")) return;
      await backend.deleteTopic(el.dataset.id);
      toast("Konu silindi.");
      location.hash = "#/";
    } else if (act === "del-reply") {
      ev.preventDefault();
      if (!canModerate() || currentView.name !== "topic") return;
      if (!confirm("Yanıt silinsin mi?")) return;
      await backend.deleteReply(currentView.id, el.dataset.id);
      toast("Yanıt silindi.");
    } else if (act === "quote") {
      ev.preventDefault();
      if (isBanned()) return toast("Hesabın askıya alındı; yanıt yazamazsın.", true);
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
