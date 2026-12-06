"use strict";
/* DonanımAvcısı — haber ana sayfası (WordPress benzeri, yalnızca yönetici yayınlar) */
const { esc, nfmt, httpUrl, imgSrc } = DA.helpers;

const SITE = { ...DA.defaults.site };
const app = document.getElementById("app");
const banners = document.getElementById("banners");
const authbox = document.getElementById("authbox");
const nav = document.getElementById("nav");

let backend = null;
let ready = false;
let currentView = { name: "home" };
const state = {
  news: [],
  user: null,
  isAdmin: false,
  mode: "demo",
  initError: "",
  dataError: "",
  newsError: ""
};

const dateText = ts => ts ? new Date(Number(ts)).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "";

const plainToHtml = src => esc(String(src || ""))
  .replace(/https?:\/\/[^\s<]+/g, m => {
    const trail = (m.match(/[.,;:!?)]+$/) || [""])[0];
    const url = trail ? m.slice(0, -trail.length) : m;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${url}</a>${trail}`;
  })
  .replace(/\r?\n/g, "<br>");

function siteHref(v) {
  let s = String(v || "").trim().replace(/^\.\//, "");
  if (!s) return "";
  if (s.startsWith("#/")) return s;
  if (httpUrl(s)) return s;
  if (/^[a-z0-9._/-]+\.(html?|apk|zip|rar|7z|pdf|exe|msi|dmg|appimage|gz)(#\S*)?$/i.test(s) && !s.startsWith("/")) return s;
  return "";
}

// Haber sayfasında forum bağlantıları forum.html'e taşınır
const forumHref = href => href.startsWith("#/") ? "forum.html" + href : href;

function navItems() {
  const arr = Array.isArray(SITE.newsNavLinks) ? SITE.newsNavLinks : DA.defaults.site.newsNavLinks;
  const list = arr
    .map(x => ({ label: String((x && x.label) || "").trim(), href: siteHref(x && x.href) }))
    .filter(x => x.label && x.href);
  if (!list.length) return DA.defaults.site.newsNavLinks;
  if (!list.some(x => /indir\.html/i.test(x.href))) list.push({ label: "İndir", href: "indir.html" });
  return list;
}

function renderNav() {
  if (!nav) return;
  nav.innerHTML = navItems().map(l => {
    const href = forumHref(l.href);
    return `<a href="${esc(href)}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(l.label)}</a>`;
  }).join("");
  const here = (location.hash || "#/");
  nav.querySelectorAll("a").forEach(a => {
    const href = a.getAttribute("href") || "";
    if (href === "index.html" || href === "index.html#/" || href === "./index.html") a.classList.add("on");
    else if (href.startsWith("#/") && href === here) a.classList.add("on");
  });
}

function applyTheme() {
  const root = document.documentElement;
  const hex = (v, d) => /^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : d;
  const a = hex(SITE.accent, "#a855f7");
  const b = hex(SITE.accent2, "#d946ef");
  root.style.setProperty("--accent", a);
  root.style.setProperty("--accent2", b);
  root.style.setProperty("--accent-soft", a + "22");
  root.style.setProperty("--link", b);
  root.style.setProperty("--grad", `linear-gradient(135deg,${a},${b})`);
}

function applyCustomCss() {
  const css = String(SITE.customCss || "").trim();
  let el = document.getElementById("siteCustomCss");
  if (!css) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("style"); el.id = "siteCustomCss"; document.head.appendChild(el); }
  el.textContent = css;
}

function siteAnnouncement() {
  const ann = SITE.announcement || {};
  const text = String(ann.text || "").trim();
  if (!ann.enabled || !text) return "";
  let closed = "";
  try { closed = localStorage.getItem("da.annClosed") || ""; } catch {}
  if (closed === text) return "";
  return `<div class="demo-banner ann-banner"><span>📢</span><div>${plainToHtml(text)}</div><button type="button" class="btn ghost sm" data-act="dismiss-ann">Kapat</button></div>`;
}

function demoBanner() {
  if (state.mode !== "demo") return "";
  if (state.initError) return `<div class="demo-banner err-banner"><span>⚠</span><div><b>Firebase başlatılamadı:</b> ${esc(state.initError)}</div></div>`;
  return `<div class="demo-banner"><span>⚙</span><div><b>Demo modu:</b> haberler yalnızca bu tarayıcıda saklanıyor.</div></div>`;
}

function newsErrorBanner() {
  if (!state.newsError) return "";
  return `<div class="demo-banner err-banner"><span>⚠</span><div><b>Haberler yüklenemedi:</b> ${esc(state.newsError)}. Firestore güvenlik kurallarını kontrol et.</div></div>`;
}

function renderBanners() {
  if (!banners) return;
  banners.innerHTML = siteAnnouncement() + newsErrorBanner() + demoBanner();
}

function emptyText(html) {
  const d = document.createElement("div");
  d.innerHTML = html || "";
  return (d.textContent || "").replace(/\s+/g, " ").trim();
}

function excerptOf(n) {
  const ex = String(n.excerpt || "").trim();
  if (ex) return ex;
  const t = emptyText(n.body);
  return t.length > 160 ? t.slice(0, 157).trimEnd() + "…" : t;
}

function coverHtml(n, cls = "news-cover") {
  const src = imgSrc(n.cover);
  if (src) return `<span class="${cls}"><img src="${esc(src)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('no-img');this.remove()"></span>`;
  return `<span class="${cls} no-img" style="--c:${DA.helpers.avatarColor(n.category || n.title)}">${esc(String(n.category || n.title || "H").slice(0, 2).toUpperCase())}</span>`;
}

function renderAuth() {
  if (!authbox) return;
  authbox.innerHTML = state.isAdmin
    ? `<a class="btn ghost sm" href="admin.html#news">Panel</a><a class="btn primary sm" href="admin.html#news">+ Haber</a>`
    : "";
}

function renderFoot() {
  const foot = document.getElementById("foot");
  if (!foot) return;
  const arr = Array.isArray(SITE.footerLinks) ? SITE.footerLinks : DA.defaults.site.footerLinks;
  const links = arr
    .map(x => ({ label: String((x && x.label) || "").trim(), href: siteHref(x && x.href) }))
    .filter(x => x.label && x.href);
  foot.innerHTML = `<div class="row">
    <span><b>${esc(SITE.title)}</b> — ${esc(SITE.footerText || "")}</span>
    <span class="grow"></span>
    ${links.map(l => { const href = forumHref(l.href); return `<a href="${esc(href)}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(l.label)}</a>`; }).join("")}
    ${state.isAdmin ? `<a href="admin.html">Yönetim paneli</a>` : ""}
    <span>© ${new Date().getFullYear()}</span>
  </div>`;
}

function applySite() {
  document.title = SITE.title + (SITE.tagline ? " — " + SITE.tagline : "");
  applyTheme();
  applyCustomCss();
  renderNav();
  const brand = document.querySelector(".brand");
  if (brand) {
    const logo = imgSrc(SITE.logo) || "images/logo.png";
    const logoHtml = `<img class="brand-logo" src="${esc(logo)}" alt="" onerror="this.onerror=null;this.src='images/logo.png'">`;
    const words = String(SITE.title).trim().split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const last = words.pop();
      brand.innerHTML = logoHtml + esc(words.join(" ")) + ' <span>' + esc(last) + "</span>";
    } else {
      const camel = String(SITE.title).trim().match(/^(.+?)([A-ZÇĞİÖŞÜ][a-zçğıöşü]+)$/);
      brand.innerHTML = camel
        ? logoHtml + esc(camel[1]) + '<span>' + esc(camel[2]) + "</span>"
        : logoHtml + esc(SITE.title);
    }
  }
  const meta = document.querySelector('meta[name="description"]');
  if (meta && SITE.description) meta.content = SITE.description;
  renderBanners();
  renderFoot();
}

/* ==================== görünüm ==================== */
function newsCard(n) {
  return `<a class="news-card" href="#/haber/${encodeURIComponent(n.id)}">
    ${coverHtml(n, "news-card-cover")}
    <span class="news-card-body">
      ${n.category ? `<span class="news-badge">${esc(n.category)}</span>` : ""}
      <b>${esc(n.title)}</b>
      <small>${esc(excerptOf(n))}</small>
      <span class="news-meta">${esc(dateText(n.createdAt))}</span>
    </span>
  </a>`;
}

function renderHome() {
  const list = state.news;
  const featured = list[0];
  const rest = list.slice(1);
  let html;
  if (!list.length) {
    html = state.newsError ? `<section class="news-empty">
      <h1>Haberler yüklenemedi</h1>
      <p>Firestore bağlantısını ve güvenlik kurallarını kontrol edip sayfayı yenile.</p>
      <a class="btn ghost" href="forum.html#/">Foruma git</a>
    </section>` : `<section class="news-empty">
      <h1>Henüz haber yok</h1>
      <p>Yönetici ilk haberi yayınladığında burada görünecek.</p>
      ${state.isAdmin ? `<a class="btn primary" href="admin.html#news">+ İlk haberi yaz</a>` : `<a class="btn ghost" href="forum.html#/">Foruma git</a>`}
    </section>`;
  } else {
    html = `<section class="news-hero">
      <a class="news-hero-media" href="#/haber/${encodeURIComponent(featured.id)}">
        ${coverHtml(featured, "news-hero-cover")}
      </a>
      <div class="news-hero-txt">
        ${featured.category ? `<span class="news-badge">${esc(featured.category)}</span>` : ""}
        <h1>${esc(featured.title)}</h1>
        <p>${esc(excerptOf(featured))}</p>
        <div class="news-hero-meta">${esc(dateText(featured.createdAt))}${featured.authorName ? " · " + esc(featured.authorName) : ""}</div>
        <a class="btn primary" href="#/haber/${encodeURIComponent(featured.id)}">Haberi oku</a>
      </div>
    </section>
    <section class="block news-block">
      <div class="block-head"><h2>${esc(SITE.newsHeading || "Son haberler")}</h2><span class="news-count">${nfmt(list.length)} haber</span></div>
      ${rest.length ? `<div class="news-grid">${rest.map(newsCard).join("")}</div>` : `<p class="empty">Başka haber yok.</p>`}
    </section>`;
  }
  app.innerHTML = html;
  renderFoot();
}

function renderArticle(id) {
  const n = state.news.find(x => x.id === id);
  if (!n) {
    app.innerHTML = state.newsError
      ? `<div class="page-card"><p class="empty">Haber yüklenemedi: ${esc(state.newsError)}. <a href="index.html#/" style="color:var(--link)">Haberler</a></p></div>`
      : `<div class="page-card"><p class="empty">Haber bulunamadı ya da kaldırılmış. <a href="index.html#/" style="color:var(--link)">Haberler</a></p></div>`;
    renderFoot();
    return;
  }
  const body = window.DOMPurify ? DOMPurify.sanitize(n.body || "", { USE_PROFILES: { html: true } }) : esc(n.body || "");
  app.innerHTML = `<article class="news-article">
    <a class="news-back" href="index.html#/">← Tüm haberler</a>
    <header class="news-article-head">
      ${n.category ? `<span class="news-badge">${esc(n.category)}</span>` : ""}
      <h1>${esc(n.title)}</h1>
      <div class="news-article-meta">${esc(dateText(n.createdAt))}${n.authorName ? " · " + esc(n.authorName) : ""}${n.updatedAt && n.updatedAt - n.createdAt > 60000 ? `<span> · Güncellendi: ${esc(dateText(n.updatedAt))}</span>` : ""}</div>
    </header>
    ${n.cover && imgSrc(n.cover) ? `<div class="news-article-cover"><img src="${esc(imgSrc(n.cover))}" alt="" loading="lazy"></div>` : ""}
    <div class="prose news-article-body">${body || "<p>İçerik yok.</p>"}</div>
    <div class="news-article-foot">
      <a class="btn ghost" href="index.html#/">← Haberlere dön</a>
      <a class="btn primary" href="forum.html#/">Forumu tartış</a>
    </div>
  </article>`;
  renderFoot();
}

function route() {
  if (!ready) return;
  const hash = location.hash || "#/";
  if (/^#\/(konu|uye|kategori|sayfa|ara|yeni|uyeler|kurallar|rutbeler|cps|ayarlar)\b/.test(hash)) {
    location.replace("forum.html" + hash);
    return;
  }
  const m = hash.match(/^#\/haber\/(.+)$/);
  if (m) { currentView = { name: "article", id: decodeURIComponent(m[1]) }; return renderArticle(currentView.id); }
  currentView = { name: "home" };
  renderHome();
}

/* ==================== başlangıç ==================== */
async function boot() {
  app.innerHTML = `<p class="skeleton">Haberler yükleniyor…</p>`;
  applySite();
  try {
    backend = await DA.createBackend();
  } catch (e) {
    app.innerHTML = `<div class="page-card"><h1>Bağlantı kurulamadı</h1><p class="empty">${esc(e.message || "Bilinmeyen hata")}</p></div>`;
    return;
  }
  state.mode = backend.mode;
  state.initError = backend.initError || "";
  renderBanners();

  backend.watchConfig(c => { Object.assign(SITE, c || {}); applySite(); });
  backend.watchNews(list => {
    state.news = list || [];
    state.newsError = "";
    if (ready) route();
  }, err => {
    state.newsError = (err && (err.code || err.message)) || "okunamadı";
    renderBanners();
    if (ready) route();
  });
  backend.onAuth(async u => {
    state.user = u;
    state.isAdmin = false;
    if (u) { try { state.isAdmin = await backend.isAdmin(); } catch {} }
    renderAuth();
    renderFoot();
    if (ready && currentView.name === "home") route();
  });

  ready = true;
  route();
  addEventListener("hashchange", route);
}

document.addEventListener("click", ev => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  if (el.dataset.act === "dismiss-ann") {
    ev.preventDefault();
    const text = String((SITE.announcement || {}).text || "").trim();
    try { localStorage.setItem("da.annClosed", text); } catch {}
    const ann = document.querySelector(".ann-banner");
    if (ann) ann.remove();
  }
});

boot();
