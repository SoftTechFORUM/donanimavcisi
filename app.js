"use strict";
/* DonanımAvcısı — forum ön yüzü */
const { esc, mdToHtml, avatarColor, initials, timeAgo, fullDate, nfmt, httpUrl, imgSrc, dmThreadId } = DA.helpers;

// Markdown kapalı: düz metin + satır araları + otomatik tıklanabilir bağlantılar
const plainToHtml = src => esc(String(src || ""))
  .replace(/https?:\/\/[^\s<]+/g, m => {
    const trail = (m.match(/[.,;:!?)]+$/) || [""])[0];
    const url = trail ? m.slice(0, -trail.length) : m;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${url}</a>${trail}`;
  })
  .replace(/\r?\n/g, "<br>");

/* ==================== profil görselleri (dosya → küçültülmüş data URL) ==================== */
function compressImageFile(file, maxW, maxH, quality, maxChars) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) return reject(new Error("PNG, JPG, WEBP veya GIF seç."));
    if (file.size > 12 * 1024 * 1024) return reject(new Error("Dosya 12 MB'tan büyük olamaz."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let out = "";
      // WebP üretemeyen tarayıcılarda (eski Safari) JPEG'e düş.
      for (const q of [quality, Math.max(0.55, quality - 0.12), 0.55, 0.45]) {
        const webp = canvas.toDataURL("image/webp", q);
        const jpeg = canvas.toDataURL("image/jpeg", q);
        const best = webp.length <= jpeg.length ? webp : jpeg;
        if (best.length <= maxChars) { out = best; break; }
        if (!out || best.length < out.length) out = best;
      }
      if (out.length > maxChars) return reject(new Error("Görsel sıkıştırılamadı; daha küçük bir dosya dene."));
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Resim açılamadı.")); };
    img.src = url;
  });
}

function saveErrorText(e, fallback) {
  const msg = String((e && e.message) || "");
  if ((e && e.code === "permission-denied") || /permission|insufficient/i.test(msg)) {
    return "Kaydedilemedi: Firestore kuralları güncel değil. Console → Firestore → Rules bölümüne firebase-rules.txt içeriğini yapıştırıp Publish et.";
  }
  return msg || fallback;
}

// Mobilde uzun basma menüsünü engelle; masaüstünde sağ tık çalışmaya devam etsin.
document.addEventListener("contextmenu", (e) => {
  if (!isCoarsePointer()) return;
  if (e.target.closest("input, textarea, [contenteditable='true']")) return;
  e.preventDefault();
});
document.addEventListener("dragstart", (e) => {
  if (e.target.closest("a, img")) e.preventDefault();
});

/* ==================== metin seçme / kopyalama (mobil) ==================== */
// Mobilde tarayıcının kendi metin seçimi Google araması açıyor; onun yerine
// uzun basınca metni vurgulayıp uygulama içi kopyalama çubuğu gösterilir.
const selBarEl = document.getElementById("selBar");
const selBarLabel = document.getElementById("selBarLabel");
let selPressure = null, selTimer = null, selEl = null;

function isCoarsePointer() {
  return !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
}

function cancelSelPressure() {
  if (selTimer) { clearTimeout(selTimer); selTimer = null; }
  selPressure = null;
}

function clearSelHighlight() {
  document.querySelectorAll(".sel-hl").forEach(x => x.classList.remove("sel-hl"));
  selEl = null;
  if (selBarEl) selBarEl.hidden = true;
}

function textBlockFromPoint(x, y) {
  let node = null;
  if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    node = r && r.startContainer;
  } else if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    node = p && p.offsetNode;
  }
  const el = node ? (node.nodeType === 3 ? node.parentElement : node) : null;
  return el ? el.closest("p, li, h1, h2, h3, h4, blockquote, pre, td, .topic-main b, .cat-main b, .msg-side b, .member-main b, .member-bio, .profile-bio, .sig") : null;
}

function markSelection(block) {
  document.querySelectorAll(".sel-hl").forEach(x => x.classList.remove("sel-hl"));
  block.classList.add("sel-hl");
  selEl = block;
  if (selBarEl) {
    selBarEl.hidden = false;
    if (selBarLabel) selBarLabel.textContent = "Metin seçildi";
  }
}

function legacyCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    ok ? done() : toast("Kopyalanamadı.", true);
  } catch { toast("Kopyalanamadı.", true); }
}

function copySelText() {
  const text = (selEl ? selEl.innerText : "").trim();
  if (!text) return;
  const done = () => { toast("Kopyalandı."); clearSelHighlight(); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => legacyCopy(text, done));
  } else legacyCopy(text, done);
}

document.addEventListener("touchstart", ev => {
  if (ev.touches.length !== 1) { cancelSelPressure(); return; }
  if (selBarEl && !selBarEl.hidden && !ev.target.closest("#selBar") && !ev.target.closest(".sel-hl")) clearSelHighlight();
  if (!isCoarsePointer()) return;
  if (ev.target.closest("a, button, input, textarea, select, label, [data-act], [data-sel]")) return;
  const t = ev.touches[0];
  selPressure = { x: t.clientX, y: t.clientY };
  if (selTimer) clearTimeout(selTimer);
  selTimer = setTimeout(() => {
    selTimer = null;
    if (!selPressure) return;
    const block = textBlockFromPoint(selPressure.x, selPressure.y);
    if (!block || block.closest("#modal")) return;
    markSelection(block);
    if (navigator.vibrate) { try { navigator.vibrate(10); } catch {} }
  }, 450);
}, { passive: true });

document.addEventListener("touchmove", ev => {
  if (!selPressure) return;
  const t = ev.touches[0]; if (!t) return;
  if (Math.abs(t.clientX - selPressure.x) > 10 || Math.abs(t.clientY - selPressure.y) > 10) cancelSelPressure();
}, { passive: true });

document.addEventListener("touchend", () => { if (selTimer) cancelSelPressure(); });
document.addEventListener("touchcancel", cancelSelPressure);
addEventListener("scroll", () => { if (selEl) clearSelHighlight(); }, { passive: true });

document.addEventListener("click", ev => {
  const b = ev.target.closest("[data-sel]");
  if (!b) return;
  ev.preventDefault();
  const act = b.dataset.sel;
  if (act === "copy") copySelText();
  else if (act === "all" && selEl) {
    const scope = selEl.closest("article, .page-card, .member-card") || selEl;
    markSelection(scope.querySelector(".prose") || selEl);
    if (selBarLabel) selBarLabel.textContent = "Tüm yazı seçildi";
  } else if (act === "close") clearSelHighlight();
});

const app = document.getElementById("app");
const qInput = document.getElementById("q");
const authbox = document.getElementById("authbox");
const notifbox = document.getElementById("notifbox");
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
  dataError: "",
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
  draft: { title: "", body: "", catId: "", fileName: "", fileUrl: "", reply: "", replyTopic: "" },
  dmThreads: [],
  dmMessages: [],
  dmPeer: "",
  dmUsers: [],
  myServers: [],
  publicServers: [],
  server: null,
  serverChannels: [],
  serverMembers: [],
  serverMessages: [],
  serverChannelId: "",
  notifOpen: false
};
let ready = false;
let currentView = { name: "home" };
let replyUnsub = null;
let replyTopicId = null;
let toastTimer = null;
let cpsRun = null;
let cpsBoardSeq = 0;
let dmThreadsUnsub = null;
let dmMessagesUnsub = null;
let dmPeerUid = "";
let serverUnsubs = [];
let serverChannelUnsub = null;
let dmInit = false;
let dmLastAt = {};

/* ==================== yardımcılar ==================== */
const catName = id => (state.cats.find(c => c.id === id) || {}).name || "Bilinmeyen bölüm";
const sortTopics = list => [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.lastReplyAt || 0) - (a.lastReplyAt || 0));
const topicsByCat = id => sortTopics(state.topics.filter(t => t.catId === id));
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

/* ==================== rütbeler ==================== */
const RANKS = [
  { min: 0, name: "Çaylak Avcı", short: "Çaylak", color: "#94a3b8", desc: "Foruma yeni katıldın. İlk konunu aç ve topluluğa tanış." },
  { min: 10, name: "Donanım Meraklısı", short: "Meraklı", color: "#34d399", desc: "Parçaları tanımaya başladın; sorular sormaya devam et." },
  { min: 30, name: "Parça Toplayıcı", short: "Toplayıcı", color: "#22d3ee", desc: "Sistem toplama ve parça seçimi sohbetlerine katılıyorsun." },
  { min: 80, name: "Overclockçu", short: "Overclockçu", color: "#a78bfa", desc: "İnce ayarlar, sıcaklıklar ve performans senin alanın." },
  { min: 180, name: "Sistem Uzmanı", short: "Uzman", color: "#f59e0b", desc: "Topluluk sorularına güvenilir yanıtlar veriyorsun." },
  { min: 400, name: "Avcı Ustası", short: "Usta", color: "#fb7185", desc: "Donanım avcılığında usta seviyesine ulaştın." },
  { min: 800, name: "Efsane Avcı", short: "Efsane", color: "#facc15", desc: "Adın toplulukta efsaneler arasında anılıyor." }
];
const rankScore = u => Math.max(0, (Number(u && u.topicCount) || 0) * 5 + (Number(u && u.replyCount) || 0) * 2);
function rankOf(u) {
  const score = rankScore(u);
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (score >= RANKS[k].min) i = k;
  const cur = RANKS[i], next = RANKS[i + 1] || null;
  const prog = next ? Math.min(100, Math.round(((score - cur.min) / (next.min - cur.min)) * 100)) : 100;
  return { lvl: i + 1, cur, next, score, prog, toNext: next ? Math.max(0, next.min - score) : 0 };
}
function rankChip(u, opts = {}) {
  if (!u) return "";
  const r = rankOf(u);
  const label = opts.full ? r.cur.name : r.cur.short;
  return `<span class="rank${opts.big ? " big" : ""}" style="--rank-color:${r.cur.color}" title="${esc(r.cur.name)} · Lv${r.lvl} · ${nfmt(r.score)} puan">Lv${r.lvl} · ${esc(label)}</span>`;
}
const eggUnlocked = () => { try { return localStorage.getItem("da.egg") === "1"; } catch { return false; } };
window.__eggReveal = () => { if (typeof toast === "function") toast("Gizli avcı bulundu: DA-07-AVCI"); };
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
    ${p.name ? `<div class="msg-rank">${rankChip(p)}</div>` : ""}
    <small class="msg-date">${fullDate(date)}</small>
  </aside>`;
};
const sigHtml = uid => {
  const p = profileOf(uid) || {};
  return p.signature ? `<div class="sig">${plainToHtml(p.signature)}</div>` : "";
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
    syncDataError();
    return true;
  } catch { syncDataError(); return false; }
}

function siteHref(v) {
  let s = String(v || "").trim().replace(/^\.\//, "");
  if (!s) return "";
  if (s.startsWith("#/")) return s;
  if (httpUrl(s)) return s;
  if (/^[a-z0-9._/-]+\.(html?|apk|zip|rar|7z|pdf|exe|msi|dmg|appimage|gz)(#\S*)?$/i.test(s) && !s.startsWith("/")) return s;
  return "";
}

function navItems() {
  const arr = Array.isArray(SITE.navLinks) ? SITE.navLinks : DA.defaults.site.navLinks;
  const list = arr
    .map(x => ({ label: String((x && x.label) || "").trim(), href: siteHref(x && x.href) }))
    .filter(x => x.label && x.href);
  if (!list.length) return DA.defaults.site.navLinks;
  const add = (label, href, after) => {
    if (list.some(x => x.href === href)) return;
    const i = after ? list.findIndex(x => x.href === after) : -1;
    if (i >= 0) list.splice(i + 1, 0, { label, href });
    else list.push({ label, href });
  };
  add("Mesajlar", "#/mesajlar", "#/uyeler");
  add("Topluluklar", "#/topluluklar", "#/mesajlar");
  if (!list.some(x => x.href === "#/rutbeler")) list.push({ label: "Rütbeler", href: "#/rutbeler" });
  if (!list.some(x => x.href === "#/cps")) list.push({ label: "CPS", href: "#/cps" });
  if (!list.some(x => /indir\.html/i.test(x.href))) list.push({ label: "İndir", href: "indir.html" });
  return list;
}

function footItems() {
  const arr = Array.isArray(SITE.footerLinks) ? SITE.footerLinks : DA.defaults.site.footerLinks;
  return arr
    .map(x => ({ label: String((x && x.label) || "").trim(), href: siteHref(x && x.href) }))
    .filter(x => x.label && x.href);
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

function renderNav() {
  const nav = document.getElementById("nav");
  if (!nav) return;
  nav.innerHTML = navItems().map(l => `<a href="${esc(l.href)}"${l.href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(l.label)}</a>`).join("");
  markNavActive();
}

function markNavActive() {
  const hash = location.hash || "#/";
  document.querySelectorAll("#nav a").forEach(a => {
    const h = a.getAttribute("href") || "";
    a.classList.toggle("on", h === hash || (h.startsWith("#/") && h !== "#/" && hash.startsWith(h + "/")));
  });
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

function renderFoot() {
  const foot = document.getElementById("foot");
  if (!foot) return;
  const links = footItems();
  foot.innerHTML = `<div class="row">
    <span><b>${esc(SITE.title)}</b> — ${esc(SITE.footerText || "")}</span>
    <span class="grow"></span>
    ${links.map(l => `<a href="${esc(l.href)}"${l.href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(l.label)}</a>`).join("")}
    ${state.user ? `<a href="#/ayarlar">Hesabım</a>` : ""}
    ${state.isAdmin ? `<a href="admin.html">Yönetim paneli</a>` : ""}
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
  const r = rankOf(p);
  authbox.innerHTML = `<a class="userchip" href="#/uye/${encodeURIComponent(state.user.uid)}" title="Profilim · ${esc(r.cur.name)}">${avatar(p.name, p.avatar)}<span><b>${esc(p.name)}</b><small>${role} · Lv${r.lvl}</small></span></a>` +
    `<button class="btn ghost sm" data-act="logout">Çıkış</button>`;
}

/* ==================== canlı bildirimler / DM ==================== */
const dmPeerOf = t => (t.members || []).find(id => id !== (state.user || {}).uid) || "";
const dmPeerName = (t, peer) => {
  const p = state.profiles[peer] || {};
  return p.name || ((t.memberNames || {})[peer]) || "Üye";
};
const dmReadKey = tid => "da.dmRead." + ((state.user || {}).uid || "") + "." + tid;
function dmReadAt(tid) {
  try { return Number(localStorage.getItem(dmReadKey(tid))) || 0; } catch { return 0; }
}
function dmMarkRead(tid, at) {
  if (!tid) return;
  try { localStorage.setItem(dmReadKey(tid), String(Number(at) || Date.now())); } catch {}
}
function dmUnreadThreads() {
  if (!state.user) return [];
  return state.dmThreads.filter(t => t.lastAt && t.lastSender && t.lastSender !== state.user.uid && Number(t.lastAt) > dmReadAt(t.id));
}
function desktopNotificationsOn() {
  return "Notification" in window && Notification.permission === "granted" && localStorage.getItem("da.notifyDesktop") === "1";
}
function emptyNotifText() {
  return `<p class="notif-empty">Yeni bildirim yok. Sana mesaj geldiğinde burada görünecek.</p>`;
}
function renderNotifBox() {
  if (!notifbox) return;
  if (!state.user) { notifbox.innerHTML = ""; return; }
  const unread = dmUnreadThreads().slice(0, 6);
  const count = dmUnreadThreads().length;
  let desktopBtn = "";
  if ("Notification" in window) {
    if (Notification.permission === "granted") {
      desktopBtn = `<button type="button" class="notif-setting" data-act="notify-setting">${desktopNotificationsOn() ? "Masaüstü bildirimleri açık" : "Masaüstü bildirimlerini aç"}</button>`;
    } else if (Notification.permission === "denied") {
      desktopBtn = `<span class="notif-setting off">Tarayıcı bildirim izni kapalı</span>`;
    } else {
      desktopBtn = `<button type="button" class="notif-setting" data-act="notify-enable">Masaüstü bildirimlerini aç</button>`;
    }
  }
  notifbox.innerHTML = `<div class="notif-wrap">
    <button type="button" class="notif-btn" data-act="notif-toggle" aria-label="Bildirimler" aria-expanded="${state.notifOpen ? "true" : "false"}">
      <span aria-hidden="true">🔔</span>${count ? `<span class="notif-badge">${count > 9 ? "9+" : count}</span>` : ""}
    </button>
    <div class="notif-panel" ${state.notifOpen ? "" : "hidden"}>
      <div class="notif-head"><b>Bildirimler</b><button type="button" class="notif-x" data-act="notif-close" aria-label="Kapat">×</button></div>
      ${unread.length ? unread.map(t => {
        const peer = dmPeerOf(t);
        return `<a class="notif-item" href="#/mesajlar/${encodeURIComponent(peer)}" data-act="notif-open">
          ${avatar(dmPeerName(t, peer), (state.profiles[peer] || {}).avatar)}
          <span class="notif-item-main"><b>${esc(dmPeerName(t, peer))}</b><small>${esc(String(t.lastMessage || "Yeni mesaj").slice(0, 90))}</small></span>
          <span class="notif-time">${timeAgo(t.lastAt)}</span>
        </a>`;
      }).join("") : emptyNotifText()}
      <div class="notif-foot"><a href="#/mesajlar" data-act="notif-open">Tüm mesajlar</a>${desktopBtn}</div>
    </div>
  </div>`;
}
function refreshDmThreadList() {
  const box = document.getElementById("dmThreadList");
  if (box) box.innerHTML = dmThreadListHtml();
}
function notifyNewDm(t) {
  const peer = dmPeerOf(t);
  if (!state.user || !peer) return;
  if (currentView.name === "messages" && currentView.uid === peer) {
    dmMarkRead(t.id, t.lastAt);
    return;
  }
  const name = dmPeerName(t, peer);
  const body = String(t.lastMessage || "Yeni bir mesajın var.").slice(0, 120);
  toast(`💬 ${name}: ${body}`);
  if (desktopNotificationsOn()) {
    try {
      const n = new Notification(`DonanımAvcısı — ${name}`, { body, icon: "images/icon-192.png", tag: "dm-" + t.id });
      n.onclick = () => {
        try { window.focus(); } catch {}
        location.hash = "#/mesajlar/" + encodeURIComponent(peer);
        n.close();
      };
    } catch {}
  }
}
async function enableDesktopNotifications() {
  if (!("Notification" in window)) return toast("Bu tarayıcı masaüstü bildirimlerini desteklemiyor.", true);
  if (Notification.permission === "denied") return toast("Bildirim izni tarayıcı ayarlarından engellenmiş.", true);
  try {
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm === "granted") {
      try { localStorage.setItem("da.notifyDesktop", "1"); } catch {}
      toast("Masaüstü bildirimleri açıldı.");
    } else {
      toast("Bildirim izni verilmedi.", true);
    }
  } catch { toast("Bildirim izni alınamadı.", true); }
  renderNotifBox();
}
function toggleDesktopSetting() {
  if (!("Notification" in window) || Notification.permission !== "granted") return enableDesktopNotifications();
  try {
    if (desktopNotificationsOn()) {
      localStorage.setItem("da.notifyDesktop", "0");
      toast("Masaüstü bildirimleri kapatıldı.");
    } else {
      localStorage.setItem("da.notifyDesktop", "1");
      toast("Masaüstü bildirimleri açıldı.");
    }
  } catch {}
  renderNotifBox();
}
function stopDmWatch() {
  if (dmThreadsUnsub) { dmThreadsUnsub(); dmThreadsUnsub = null; }
  state.dmThreads = [];
  dmInit = false;
  dmLastAt = {};
  renderNotifBox();
}
function startDmWatch() {
  stopDmWatch();
  if (!state.user || !backend || !backend.watchDmThreads) return;
  dmThreadsUnsub = backend.watchDmThreads(list => {
    const rows = list || [];
    const u = state.user;
    if (!u) return;
    const first = !dmInit;
    const prev = dmLastAt;
    const next = {};
    rows.forEach(t => {
      const at = Number(t.lastAt) || 0;
      next[t.id] = at;
      if (!first && at > (Number(prev[t.id]) || 0) && t.lastSender && t.lastSender !== u.uid) notifyNewDm(t);
    });
    dmLastAt = next;
    dmInit = true;
    state.dmThreads = rows;
    const peerUids = rows.map(dmPeerOf).filter(Boolean);
    if (peerUids.length) ensureProfiles(peerUids).then(changed => {
      if (changed) { renderNotifBox(); refreshDmThreadList(); }
    });
    renderNotifBox();
    refreshDmThreadList();
  }, () => syncDataError());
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

  const watchErr = () => syncDataError();
  backend.watchConfig(c => {
    Object.assign(SITE, c || {});
    applySite();
    if (ready && (currentView.name === "home" || currentView.name === "rules")) renderCurrent();
  }, watchErr);
  backend.watchCategories(list => { state.cats = list || []; refresh("cats"); }, watchErr);
  backend.watchTopics(list => {
    state.topics = list || [];
    ensureProfiles(state.topics.slice(0, 20).map(t => t.authorUid))
      .then(changed => { if (changed) refresh("profiles"); });
    refresh("topics");
  }, watchErr);
  const memberCount = backend.countUsers
    ? backend.countUsers()
    : backend.listUsers().then(list => (list || []).length);
  memberCount
    .then(n => {
      state.memberCount = Number(n) || 0;
      if (ready && currentView.name === "home") renderHome();
    })
    .catch(() => {})
    .finally(syncDataError);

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
    if (u) startDmWatch();
    else { stopDmWatch(); stopDmMessagesWatch(); clearServerWatch(); }
    renderNotifBox();
    refresh("auth");
  });

  ready = true;
  route(true);
}

/* ==================== yönlendirme ==================== */
function route(scroll) {
  if (!ready) return;
  clearSelHighlight();
  const hash = location.hash.replace(/^#\/?/, "");
  const parts = hash.split("/").map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  const seg = parts[0] || "";

  if (!(seg === "mesajlar" && parts[1] && currentView.name === "messages" && currentView.uid === parts[1])) stopDmMessagesWatch();
  if (!(seg === "sunucu" && parts[1] && currentView.name === "server" && currentView.sid === parts[1])) clearServerWatch();
  if (state.notifOpen) { state.notifOpen = false; renderNotifBox(); }

  if (seg !== "konu" && replyUnsub) {
    replyUnsub();
    replyUnsub = null;
    replyTopicId = null;
  }
  if (seg !== "cps" && cpsRun) {
    cpsRun.cancel();
    cpsRun = null;
  }

  if (scroll) window.scrollTo(0, 0);
  document.querySelectorAll("#nav a").forEach(a => a.classList.remove("on"));
  markNavActive();

  if (!seg) { currentView = { name: "home" }; return renderHome(); }
  if (seg === "kategori") { currentView = { name: "category", id: parts[1] }; return renderCategory(parts[1]); }
  if (seg === "konu") { currentView = { name: "topic", id: parts[1] }; return renderTopic(parts[1]); }
  if (seg === "yeni") { currentView = { name: "new", catId: parts[1] || "" }; return renderNew(parts[1] || ""); }
  if (seg === "uyeler") {
    currentView = { name: "members" };
    return renderMembers();
  }
  if (seg === "uye") { currentView = { name: "profile", uid: parts[1] || "" }; return renderProfile(parts[1] || ""); }
  if (seg === "mesajlar") { currentView = { name: "messages", uid: parts[1] || "" }; return renderMessages(parts[1] || ""); }
  if (seg === "topluluklar") { currentView = { name: "servers" }; return renderServers(); }
  if (seg === "sunucu") { currentView = { name: "server", sid: parts[1] || "", cid: parts[2] || "" }; return renderServer(parts[1] || "", parts[2] || ""); }
  if (seg === "ayarlar") { currentView = { name: "settings" }; return renderSettings(); }
  if (seg === "rutbeler") {
    currentView = { name: "ranks" };
    return renderRanks();
  }
  if (seg === "cps") {
    currentView = { name: "cps" };
    return renderCps();
  }
  if (seg === "kurallar") {
    currentView = { name: "rules" };
    return renderRules();
  }
  if (seg === "sayfa") {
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
  if (v === "cps") return;
  if (v === "messages") {
    if (kind === "auth") renderCurrent();
    return;
  }
  if (v === "server") {
    if (kind === "auth") renderCurrent();
    return;
  }
  if (v === "settings") {
    if (!state.user) { renderCurrent(); return; }
    const form = document.getElementById("profileForm");
    if (kind === "auth" && (!form || form.dataset.profile !== "1") && state.profile) { renderCurrent(); return; }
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
    case "messages": return renderMessages(currentView.uid);
    case "servers": return renderServers();
    case "server": return renderServer(currentView.sid, currentView.cid);
    case "settings": return renderSettings();
    case "rules": return renderRules();
    case "ranks": return renderRanks();
    case "cps": return renderCps();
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
    <span class="topic-main"><b>${t.pinned ? '<span class="badge pin">Sabit</span> ' : ""}${t.locked ? '<span class="badge lock">Kilitli</span> ' : ""}${esc(t.title)}</b><small>${esc(catName(t.catId))} · ${esc(name)} · ${timeAgo(t.createdAt)}</small></span>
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

function dataErrorBanner() {
  if (!state.dataError) return "";
  const hint = state.isAdmin
    ? "Kuralları Firebase Console → Firestore → Rules bölümünde Publish et; sorun sürerse güncel dosyaların yüklendiğinden emin ol."
    : "Site yöneticisinin Firestore ayarlarını güncellemesi gerekiyor.";
  return `<div class="demo-banner err-banner"><span>⚠</span><div><b>Veri hatası:</b> ${esc(state.dataError)}. ${hint}</div></div>`;
}

function syncDataError() {
  const err = backend && backend.getDataError ? backend.getDataError() : "";
  if (err !== state.dataError) { state.dataError = err; renderBanners(); }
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

function renderBanners() {
  if (!banners) return;
  banners.innerHTML = siteAnnouncement() + dataErrorBanner() + demoBanner() + banBanner();
}

function androidPromo() {
  const p = SITE.promo || {};
  if (p.enabled === false) return "";
  let off = false;
  try { off = localStorage.getItem("da.androidPromo") === "1"; } catch {}
  if (off) return "";
  const url = siteHref(p.url) || "";
  if (!url) return "";
  const isFile = /\.(apk|zip|rar|7z|pdf|exe|msi|dmg|appimage|gz)(#|$)/i.test(url);
  return `<section class="app-promo">
    <img src="images/icon-192.png" alt="${esc(SITE.title)} uygulama ikonu">
    <div class="app-promo-txt"><b>${esc(p.title || "")}</b><p>${esc(p.text || "")}</p></div>
    <div class="app-promo-acts">
      <a class="btn primary" href="${esc(url)}"${url.startsWith("http") ? ' target="_blank" rel="noopener"' : (isFile ? " download" : "")}>${esc(p.label || "İndir")}</a>
      <button class="btn ghost sm" data-act="dismiss-app" aria-label="Tanıtımı kapat">Kapat</button>
    </div>
  </section>`;
}

function heroTitleHtml() {
  const custom = String(SITE.heroTitle || "").trim();
  const words = (custom || SITE.title + " Forum").split(/\s+/).filter(Boolean);
  const last = words.pop() || "";
  return words.length ? esc(words.join(" ")) + " <span>" + esc(last) + "</span>" : esc(last);
}

function renderHome() {
  const cats = state.cats;
  const latest = sortTopics(state.topics).slice(0, 8);
  const gameCat = cats.find(c => c.id === "oyun" || /oyun/i.test(c.name));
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

  const btn2Href = siteHref(SITE.heroBtn2Href);
  const btn2 = String(SITE.heroBtn2 || "").trim() && btn2Href
    ? `<a class="btn ghost" href="${esc(btn2Href)}"${btn2Href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(SITE.heroBtn2)}</a>` : "";
  const stats = SITE.showStats === false ? "" : `<div class="hero-stats">
      <div><b>${nfmt(state.topics.length)}</b><span>konu</span></div>
      <div><b>${nfmt(totalReplies())}</b><span>mesaj</span></div>
      <div><b>${nfmt(cats.length)}</b><span>bölüm</span></div>
      <div><b>${nfmt(state.memberCount)}</b><span>üye</span></div>
    </div>`;

  app.innerHTML = `
  <section class="hero">
    <div class="hero-txt">
      <h1>${heroTitleHtml()}</h1>
      <p>${esc(SITE.heroText || "")}</p>
      <div class="hero-actions">
        <button class="btn primary" data-act="new-topic">${esc(SITE.heroBtn1 || "+ Konu aç")}</button>
        ${gameCat ? `<button class="btn ghost" data-act="new-topic-cat" data-cat="${esc(gameCat.id)}">Oyun paylaş</button>` : ""}
        ${btn2}
      </div>
    </div>
    ${stats}
  </section>
  ${androidPromo()}
  ${cpsTeaser()}
  ${SITE.showCategories === false ? "" : `<section class="block">
    <div class="block-head"><h2>Bölümler</h2><span style="font-size:.78rem;color:var(--muted)">${nfmt(cats.length)} bölüm</span></div>
    ${catCards || emptyBox("Henüz bölüm yok. Yönetici panelinden bölüm ekleyin.")}
  </section>`}
  ${SITE.showLatest === false ? "" : `<section class="block">
    <div class="block-head"><h2>Son konular</h2><a href="#/" data-act="reload">Yenile</a></div>
    ${latest.map(topicRow).join("") || emptyBox("Henüz konu yok. İlk konuyu sen aç!")}
  </section>`}`;
  renderFoot();
  loadCpsChampion();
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
      }, () => syncDataError());
    }
  }
  const t = state.topic;
  if (!t) return;

  await ensureProfiles([t.authorUid, ...state.replies.map(r => r.authorUid)]);
  if (currentView.name !== "topic" || currentView.id !== id) return;

  app.innerHTML = `${crumbs([`<a href="#/kategori/${encodeURIComponent(t.catId)}">${esc(catName(t.catId))}</a>`, esc(t.title)])}
  <div class="page-head">
    <div><h1 style="font-size:1.35rem">${t.pinned ? '<span class="badge pin">Sabit</span> ' : ""}${t.locked ? '<span class="badge lock">Kilitli</span> ' : ""}${esc(t.title)}</h1>
      <div class="sub">${authorLink(t.authorUid, (profileOf(t.authorUid) || {}).name || t.authorName)} · ${timeAgo(t.createdAt)} · <span id="replyCount">${nfmt(t.replyCount)}</span> yanıt</div></div>
    ${canModerate() ? `<div class="hero-actions">
      <button class="btn sm" data-act="pin-topic" data-id="${esc(t.id)}" data-on="${t.pinned ? "1" : ""}">${t.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}</button>
      <button class="btn sm" data-act="lock-topic" data-id="${esc(t.id)}" data-on="${t.locked ? "1" : ""}">${t.locked ? "Kilidi aç" : "Kilitle"}</button>
      <button class="btn danger sm" data-act="del-topic" data-id="${esc(t.id)}">Konuyu sil</button>
    </div>` : ""}
  </div>
  <article class="msg">
    ${msgSide(t.authorUid, t.authorName, t.guest, t.createdAt)}
    <div class="msg-body">
      <div class="msg-meta"><span>${fullDate(t.createdAt)}</span><span class="floor">#1</span></div>
      <div class="prose">${t.format === "plain" ? plainToHtml(t.body) : mdToHtml(t.body)}</div>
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
      <div class="prose">${r.format === "plain" ? plainToHtml(r.body) : mdToHtml(r.body)}</div>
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
  if (t.locked) {
    return `<div class="composer login-cta">
      <h3>Konu kilitli</h3>
      <p>Bu konu yönetici tarafından kilitlendi; yeni yanıt yazılamaz.${canModerate() ? " Kilidi kaldırmak için üstteki “Kilidi aç” düğmesini kullan." : ""}</p>
    </div>`;
  }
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
    <textarea id="replyBody" maxlength="10000" placeholder="Yanıtını buraya yaz...">${esc(val)}</textarea>
    <div class="row"><span class="hint">${esc((myProfile() || {}).name || state.user.name)} olarak yazıyorsun</span>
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
    if (body.length > 10000) return toast("Yanıt en fazla 10.000 karakter olabilir.", true);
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
        <input id="ntTitle" maxlength="120" value="${esc(state.draft.title)}" placeholder="Konuyu kısaca anlat" required></div>
      <div class="field"><label for="ntCat">Bölüm</label>
        <select id="ntCat">${state.cats.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="ntBody">Mesaj</label>
        <textarea id="ntBody" maxlength="20000" placeholder="Konunun detayını yaz...">${esc(state.draft.body)}</textarea></div>
      <div class="form-grid">
        <div class="field"><label for="ntFileName">Dosya adı (isteğe bağlı)</label>
          <input id="ntFileName" maxlength="80" value="${esc(state.draft.fileName)}" placeholder="örn. oyun.rar, mod.zip"></div>
        <div class="field"><label for="ntFileUrl">İndirme bağlantısı (isteğe bağlı)</label>
          <input id="ntFileUrl" type="url" maxlength="500" value="${esc(state.draft.fileUrl)}" placeholder="https://..."></div>
      </div>
      <p class="hint" style="margin:-.4rem 0 0">Dosya veya oyun paylaşırken güvenilir bir indirme bağlantısı ekle. Doğrudan dosya yükleme için Firebase Storage (ücretli plan) gerekir; şu an bağlantıyla paylaşım destekleniyor.</p>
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
  const fileName = document.getElementById("ntFileName");
  const fileUrl = document.getElementById("ntFileUrl");
  title.addEventListener("input", () => { state.draft.title = title.value; });
  cat.addEventListener("change", () => { state.draft.catId = cat.value; });
  body.addEventListener("input", () => { state.draft.body = body.value; });
  fileName.addEventListener("input", () => { state.draft.fileName = fileName.value; });
  fileUrl.addEventListener("input", () => { state.draft.fileUrl = fileUrl.value; });

  document.getElementById("newForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const t = title.value.trim();
    let b = body.value.trim();
    if (t.length < 5) return toast("Başlık en az 5 karakter olmalı.", true);
    if (t.length > 120) return toast("Başlık en fazla 120 karakter olabilir.", true);
    if (b.length < 10) return toast("Mesaj en az 10 karakter olmalı.", true);
    if (b.length > 20000) return toast("Mesaj en fazla 20.000 karakter olabilir.", true);
    if (!state.cats.some(c => c.id === cat.value)) return toast("Geçerli bir bölüm seç.", true);
    const fname = fileName.value.trim();
    const furl = fileUrl.value.trim();
    if (furl) {
      if (!httpUrl(furl)) return toast("İndirme bağlantısı http:// veya https:// ile başlamalı.", true);
      const safeName = fname.replace(/\s+/g, " ").trim();
      const safeUrl = encodeURI(furl);
      b += safeName ? `\n\nDosya: ${safeName} — ${safeUrl}` : `\n\nDosya: ${safeUrl}`;
    } else if (fname) {
      return toast("Dosya adı girdin; lütfen indirme bağlantısını da ekle.", true);
    }
    if (b.length > 20000) return toast("Mesaj en fazla 20.000 karakter olabilir.", true);
    const btn = ev.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const id = await backend.createTopic({ catId: cat.value, title: t, body: b });
      state.draft.title = "";
      state.draft.body = "";
      state.draft.catId = "";
      state.draft.fileName = "";
      state.draft.fileUrl = "";
      toast("Konun yayınlandı!");
      location.hash = "#/konu/" + encodeURIComponent(id);
    } catch (e) {
      toast(e.message || "Konu açılamadı.", true);
    } finally {
      btn.disabled = false;
    }
  });
}

/* ==================== kurallar ==================== */
function renderRules() {
  const custom = String(SITE.rulesText || "").trim();
  const title = String(SITE.rulesTitle || "").trim() || "Forum kuralları";
  const body = custom ? plainToHtml(custom) : `
      <p>DonanımAvcısı herkesin rahatça paylaşım yapabildiği bir topluluktur. Aşağıdaki kurallar hem forumda hem de dosya/oyun paylaşımlarında geçerlidir.</p>
      <h2>1. Saygı</h2>
      <ul>
        <li>Hakaret, tehdit, ayrımcılık ve kişisel saldırı yasaktır.</li>
        <li>Farklı görüşlere saygı göster; tartışmayı kişiye değil konuya taşı.</li>
        <li>Yönetici ve moderatörlerin uyarılarına uy.</li>
      </ul>
      <h2>2. Konu açma</h2>
      <ul>
        <li>Konuyu doğru bölümde aç ve başlığı kısa, açıklayıcı yaz.</li>
        <li>Aynı konuyu tekrar açmak, konu dışına çıkmak ve spam yasaktır.</li>
        <li>Reklam, davet linki ve izinsiz tanıtım paylaşma.</li>
      </ul>
      <h2>3. İçerik ve telif</h2>
      <ul>
        <li>Yalnızca yasal içerik paylaş: crack, korsan oyun/yazılım, lisans anahtarı ve benzeri paylaşımlar yasaktır.</li>
        <li>Alıntı yaptığın içeriğin kaynağını belirt.</li>
        <li>Zararlı dosya, virüs veya güvenliği tehlikeye atan bağlantı paylaşma.</li>
      </ul>
      <h2>4. Oyun ve dosya paylaşımı</h2>
      <ul>
        <li>Oyun paylaşırken platform, sürüm ve kısa açıklama ekle; varsa ekran görüntüsü koy.</li>
        <li>İndirme bağlantısının güvenilir ve yasal olmasından paylaşan sorumludur.</li>
        <li>Dosyaları paylaşmadan önce virüs taramasından geçir; şüpheli dosyaları paylaşma.</li>
        <li>Dosya yükleme şu an bağlantı ile yapılır; bağlantıların süresi dolabileceğini unutma.</li>
      </ul>
      <h2>5. Kişisel bilgiler</h2>
      <ul>
        <li>Telefon, adres, kimlik numarası, şifre gibi kişisel bilgileri paylaşma.</li>
        <li>Başkasının özel bilgilerini izinsiz yayınlamak yasaktır.</li>
      </ul>
      <h2>6. Moderasyon ve ban</h2>
      <ul>
        <li>Kural ihlallerinde içerik kaldırılabilir, uyarı verilebilir veya süreli/süresiz ban uygulanabilir.</li>
        <li>Ban kararlarına itiraz etmek için yönetimle iletişime geç.</li>
      </ul>`;
  app.innerHTML = `${crumbs([title])}
  <div class="page-head"><div><h1>${esc(title)}</h1><div class="sub">Topluluğun düzenli ve güvenli kalması için</div></div></div>
  <div class="page-card">
    <div class="prose">${body}</div>
    <p class="hint" style="margin:1.2rem 0 .6rem">Kurallar güncellenebilir; son karar yönetimdedir.</p>
    <div class="hero-actions"><button class="btn primary" data-act="new-topic">+ Konu aç</button><a class="btn ghost" href="#/uyeler">Üyelere göz at</a></div>
  </div>`;
  renderFoot();
}

/* ==================== rütbeler ==================== */
function renderRanks() {
  const me = state.user ? rankOf(myProfile()) : null;
  app.innerHTML = `${crumbs(["Rütbeler"])}
  <div class="page-head"><div><h1>Rütbeler</h1><div class="sub">Her konu <b>5</b> puan, her yanıt <b>2</b> puan kazandırır</div></div></div>
  ${me ? `<section class="rank-me page-card" style="--rank-color:${me.cur.color}">
    <div class="rank-me-top"><span class="rank-me-lv">Lv${me.lvl}</span><b>${esc(me.cur.name)}</b><span class="rank-me-score">${nfmt(me.score)} puan</span></div>
    <div class="rank-bar"><span style="width:${me.prog}%"></span></div>
    <div class="rank-foot">${me.next ? `Sonraki rütbe <b>${esc(me.next.name)}</b> · ${nfmt(me.toNext)} puan kaldı` : `En yüksek rütbeye ulaştın.`}</div>
  </section>` : ""}
  <div class="rank-tiers">
    ${RANKS.map((r, i) => `<div class="rank-tier${me && me.lvl === i + 1 ? " on" : ""}" style="--rank-color:${r.color}">
      <span class="rank-tier-lv">Lv${i + 1}</span>
      <div class="rank-tier-main"><b>${esc(r.name)}</b><p>${esc(r.desc)}</p></div>
      <span class="rank-tier-min">${r.min === 0 ? "Başlangıç" : nfmt(r.min) + "+ puan"}</span>
    </div>`).join("")}
  </div>
  <div class="page-card rank-note">
    <h3>Nasıl çalışır?</h3>
    <ul>
      <li>Her açtığın konu <b>5</b>, her yanıtın <b>2</b> puan kazandırır.</li>
      <li>Rütbe yalnızca bir seviye göstergesidir; yetki vermez. Yönetici ve moderatör rozetleri ayrıdır.</li>
      <li>Silinen konu ve yanıtlar puanını düşürebilir; sayaçlar her zaman anında güncellenmeyebilir.</li>
    </ul>
  </div>`;
  renderFoot();
}

/* ==================== CPS testi ==================== */
function cpsTeaser() {
  return `<section class="cps-teaser">
    <div class="cps-teaser-txt">
      <span class="cps-teaser-badge">MİNİ OYUN</span>
      <h2>CPS Testi</h2>
      <p>1–30 saniye arası süreni seç, tıkla, rekorunu şampiyonlar tablosuna yaz.</p>
      <div class="cps-teaser-champ">5 sn şampiyonu: <b id="cpsChampion">yükleniyor…</b></div>
    </div>
    <a class="btn primary" href="#/cps">Oyna</a>
  </section>`;
}

async function loadCpsChampion() {
  const el = document.getElementById("cpsChampion");
  if (!el || !backend) return;
  try {
    const c = await backend.getCpsChampion(5);
    if (el.isConnected) el.textContent = c ? `${c.name} · ${nfmt(c.score)} tık` : "henüz yok";
  } catch {
    if (el.isConnected) el.textContent = "henüz yok";
  }
}

function cpsBoardHtml(list) {
  if (!list || !list.length) return `<p class="empty" style="padding:1rem .9rem">Henüz rekor yok. İlk kaydeden sen ol!</p>`;
  const self = state.user ? state.user.uid : "";
  const top = list.slice(0, 3);
  const rest = list.slice(3, 10);
  const pod = top.map((u, i) => `<a class="cps-podium cps-p${i + 1}${u.uid === self ? " me" : ""}" href="#/uye/${encodeURIComponent(u.uid)}">
    <span class="cps-medal">${i + 1}</span>
    <b>${esc(u.name)}</b>
    <small>${nfmt(u.score)} tık · ${(Number(u.cps) || 0).toFixed(1)} CPS</small>
  </a>`).join("");
  const rows = rest.map((u, i) => `<a class="cps-row${u.uid === self ? " me" : ""}" href="#/uye/${encodeURIComponent(u.uid)}">
    <span class="rank-no">${i + 4}</span>
    <b>${esc(u.name)}</b>
    <small>${nfmt(u.score)} tık · ${(Number(u.cps) || 0).toFixed(1)} CPS</small>
  </a>`).join("");
  return `<div class="cps-podiums">${pod}</div>${rows ? `<div class="cps-rows">${rows}</div>` : ""}`;
}

async function loadCpsBoard(duration = 5) {
  const body = document.getElementById("cpsBoardBody");
  if (!body) return;
  const seq = ++cpsBoardSeq;
  const fresh = () => seq === cpsBoardSeq && currentView.name === "cps" && body.dataset.sec === String(duration);
  try {
    const list = await backend.listCps(duration);
    if (!fresh()) return;
    body.innerHTML = cpsBoardHtml(list);
  } catch {
    if (!fresh()) return;
    body.innerHTML = `<p class="empty" style="padding:1rem .9rem">Tablo yüklenemedi.</p>`;
  }
}

function renderCps() {
  if (cpsRun) { cpsRun.cancel(); cpsRun = null; }
  const DURATIONS = [1, 5, 10, 15, 30];
  const bestKey = sec => "da.cpsBest." + sec;
  const readBest = sec => {
    try {
      const v = Number(localStorage.getItem(bestKey(sec)));
      if (v > 0 || sec !== 5) return v || 0;
      return Number(localStorage.getItem("da.cpsBest")) || 0;
    } catch { return 0; }
  };
  let duration = 5;
  app.innerHTML = `${crumbs(["CPS Testi"])}
  <div class="page-head">
    <div><h1>CPS Testi</h1><div class="sub">Süreni seç · tıkla · rekoru kaydet</div></div>
    <a class="btn ghost sm" href="#/rutbeler">Rütbeler</a>
  </div>
  <div class="cps-layout">
    <section class="game-card">
      <div class="cps-durations" role="group" aria-label="Test süresi">
        <span>Süre</span>
        ${DURATIONS.map(s => `<button type="button" class="cps-dur${s === 5 ? " on" : ""}" data-sec="${s}">${s} sn</button>`).join("")}
      </div>
      <div class="game-hud">
        <div><b id="cpsTime">5.00</b><small>saniye</small></div>
        <div><b id="cpsClicks">0</b><small>tık</small></div>
        <div><b id="cpsRate">0.0</b><small>CPS</small></div>
        <div><b id="cpsBest">${nfmt(readBest(5))}</b><small>rekorun</small></div>
      </div>
      <div class="game-bar"><span id="cpsBar"></span></div>
      <button type="button" class="cps-pad" id="cpsPad" aria-label="CPS testini başlat ve tıkla">
        <span class="cps-pad-icon">⚡</span>
        <span class="cps-pad-label" id="cpsPadLabel">BAŞLA</span>
        <span class="cps-pad-hint" id="cpsPadHint">5 saniyede kaç kez tıklayabilirsin?</span>
      </button>
      <div class="cps-result" id="cpsResult" hidden></div>
      <p class="cps-note">Fare, dokunmatik ekran ya da boşluk tuşuyla tıkla. Giriş yaptıysan skorun süre dolunca otomatik kaydedilir.</p>
    </section>
    <section class="rank-board cps-board">
      <div class="block-head"><h2 id="cpsBoardTitle">CPS sıralaması · 5 sn</h2><span class="sub-count">ilk 10</span></div>
      <div id="cpsBoardBody"><p class="empty" style="padding:1rem .9rem">Tablo yükleniyor…</p></div>
    </section>
  </div>`;
  renderFoot();

  const pad = document.getElementById("cpsPad");
  const timeEl = document.getElementById("cpsTime");
  const clicksEl = document.getElementById("cpsClicks");
  const rateEl = document.getElementById("cpsRate");
  const bestEl = document.getElementById("cpsBest");
  const barEl = document.getElementById("cpsBar");
  const labelEl = document.getElementById("cpsPadLabel");
  const hintEl = document.getElementById("cpsPadHint");
  const resultEl = document.getElementById("cpsResult");
  if (!pad || !timeEl) return;

  let phase = "idle", clicks = 0, startTs = 0, raf = 0, endTimer = 0;
  cpsRun = {
    cancel() {
      phase = "idle";
      cancelAnimationFrame(raf);
      clearTimeout(endTimer);
    }
  };

  const durButtons = [...document.querySelectorAll(".cps-dur")];

  function resetTo(sec) {
    duration = sec;
    phase = "idle";
    cancelAnimationFrame(raf);
    clearTimeout(endTimer);
    timeEl.textContent = duration.toFixed(2);
    clicksEl.textContent = "0";
    rateEl.textContent = "0.0";
    bestEl.textContent = nfmt(readBest(duration));
    barEl.style.width = "100%";
    pad.classList.remove("running", "pop");
    labelEl.textContent = "BAŞLA";
    hintEl.textContent = `${duration} saniyede kaç kez tıklayabilirsin?`;
    resultEl.hidden = true;
    resultEl.innerHTML = "";
    durButtons.forEach(b => b.classList.toggle("on", Number(b.dataset.sec) === duration));
    const title = document.getElementById("cpsBoardTitle");
    if (title) title.textContent = `CPS sıralaması · ${duration} sn`;
    const boardBody = document.getElementById("cpsBoardBody");
    if (boardBody) {
      boardBody.dataset.sec = String(duration);
      boardBody.innerHTML = `<p class="empty" style="padding:1rem .9rem">Tablo yükleniyor…</p>`;
    }
    loadCpsBoard(duration);
  }

  function start() {
    if (phase === "run") return;
    phase = "run";
    clicks = 0;
    startTs = performance.now();
    const ms = duration * 1000;
    resultEl.hidden = true;
    resultEl.innerHTML = "";
    pad.classList.add("running");
    labelEl.textContent = "TIKLA!";
    hintEl.textContent = "Hızlı ol, süre işliyor";
    timeEl.textContent = duration.toFixed(2);
    clicksEl.textContent = "0";
    rateEl.textContent = "0.0";
    barEl.style.width = "100%";
    const loop = () => {
      if (phase !== "run") return;
      const left = Math.max(0, ms - (performance.now() - startTs));
      timeEl.textContent = (left / 1000).toFixed(2);
      barEl.style.width = (left / ms * 100).toFixed(1) + "%";
      if (left > 0) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    endTimer = setTimeout(finish, ms);
  }

  function hit() {
    if (phase !== "run") return;
    if (performance.now() - startTs >= duration * 1000) return;
    clicks++;
    clicksEl.textContent = nfmt(clicks);
    const elapsed = Math.max(0.2, (performance.now() - startTs) / 1000);
    rateEl.textContent = (clicks / elapsed).toFixed(1);
    pad.classList.remove("pop");
    void pad.offsetWidth;
    pad.classList.add("pop");
  }

  async function finish() {
    if (phase !== "run") return;
    phase = "done";
    cancelAnimationFrame(raf);
    clearTimeout(endTimer);
    const sec = duration;
    const cps = clicks / sec;
    timeEl.textContent = "0.00";
    clicksEl.textContent = nfmt(clicks);
    rateEl.textContent = cps.toFixed(1);
    barEl.style.width = "0%";
    pad.classList.remove("running", "pop");
    labelEl.textContent = "TEKRAR";
    hintEl.textContent = "Rekorunu geliştir";
    const prev = readBest(sec);
    const newBest = clicks > prev;
    if (newBest) { try { localStorage.setItem(bestKey(sec), String(clicks)); } catch {} }
    bestEl.textContent = nfmt(Math.max(prev, clicks));
    resultEl.hidden = false;
    resultEl.innerHTML = `<div class="cps-result-main"><b>${nfmt(clicks)}</b><span>tık</span><em>${cps.toFixed(1)} CPS</em></div>
      <div class="cps-result-side">
        ${newBest ? `<span class="cps-new">Yeni kişisel rekor!</span>` : `<span>Kişisel rekor: ${nfmt(prev)}</span>`}
        <span>${sec} sn test</span>
        ${state.user
          ? (isBanned() ? `<span>Banlı olduğun için kaydedilmedi.</span>` : (clicks > 0 ? `<span class="cps-save" id="cpsSave">Kaydediliyor…</span>` : `<span>Kaydetmek için en az bir kez tıkla.</span>`))
          : `<a class="btn primary sm" href="#/cps" data-act="open-auth">Rekoru kaydetmek için giriş yap</a>`}
      </div>`;
    if (state.user && !isBanned() && clicks > 0) {
      try {
        const r = await backend.saveCps(clicks, sec);
        if (currentView.name !== "cps" || duration !== sec) return;
        const saveEl = document.getElementById("cpsSave");
        if (saveEl) saveEl.textContent = r && r.saved ? "Rekorun kaydedildi." : `Kayıtlı rekorun daha yüksek (${nfmt(r.best)}).`;
        if (r && r.saved) {
          toast(`${sec} sn rekorun kaydedildi!`);
          await loadCpsBoard(sec);
          const first = document.querySelector(".cps-p1.me");
          if (first) first.classList.add("cps-champ");
        }
      } catch (e) {
        if (currentView.name !== "cps" || duration !== sec) return;
        const saveEl = document.getElementById("cpsSave");
        if (saveEl) saveEl.textContent = saveErrorText(e, "Kaydedilemedi.");
      }
    }
  }

  durButtons.forEach(b => b.addEventListener("click", () => {
    const sec = Number(b.dataset.sec);
    if (sec !== duration) resetTo(sec);
  }));

  resetTo(5);

  pad.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    try { pad.focus({ preventScroll: true }); } catch {}
    if (phase === "run") hit();
    else start();
  });
  pad.addEventListener("keydown", ev => {
    if (ev.key !== " " && ev.key !== "Enter") return;
    ev.preventDefault();
    if (phase === "run") hit();
    else start();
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
        ${rankChip(u)}
        ${u.bio ? `<span class="member-bio">${esc(u.bio)}</span>` : ""}
      </span>
      <span class="member-stats">
        <span><b>${nfmt(u.topicCount)}</b><small>konu</small></span>
        <span><b>${nfmt(u.replyCount)}</b><small>mesaj</small></span>
        <span><b>${nfmt(rankScore(u))}</b><small>puan</small></span>
      </span>
    </a>`;
  }).join("");
}

async function renderMembers() {
  app.innerHTML = `<p class="skeleton">Üyeler yükleniyor…</p>`;
  let users = [];
  try { users = await backend.listUsers(); } catch {}
  syncDataError();
  if (currentView.name !== "members") return;
  state.members = users || [];
  state.memberCount = state.members.length;
  const top = [...state.members].sort((a, b) => rankScore(b) - rankScore(a) || (Number(b.replyCount) || 0) - (Number(a.replyCount) || 0)).slice(0, 5);
  const topScore = top.length ? rankScore(top[0]) : 0;
  app.innerHTML = `${crumbs(["Üyeler"])}
  <div class="page-head">
    <div><h1>Üyeler</h1><div class="sub">${nfmt(state.members.length)} kayıtlı üye · ${nfmt(state.members.filter(u => u.guest).length)} misafir</div></div>
    <div class="search" style="flex:0 1 16rem"><input id="memberSearch" placeholder="Üye ara..." autocomplete="off"></div>
  </div>
  <section class="rank-board">
    <div class="block-head"><h2>Rütbe sıralaması</h2><a class="sub-count" href="#/rutbeler">Rütbe tablosu</a></div>
    ${topScore ? `<div class="rank-list">${top.map((u, i) => `<a class="rank-row" href="#/uye/${encodeURIComponent(u.uid)}">
      <span class="rank-no">${i + 1}</span>
      ${avatar(u.name, u.avatar)}
      <span class="rank-row-main"><b>${esc(u.name)}</b><small>${nfmt(rankScore(u))} puan · ${nfmt(u.topicCount)} konu · ${nfmt(u.replyCount)} mesaj</small></span>
      ${rankChip(u)}
    </a>`).join("")}</div>` : `<p class="empty" style="padding:.8rem 1rem">Henüz rütbe puanı yok. İlk konuyu açan sıralamaya girer.</p>`}
  </section>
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
  const r = rankOf(p);
  const secret = isSelf && eggUnlocked();
  const cover = imgSrc(p.banner);
  app.innerHTML = `${crumbs([`<a href="#/uyeler">Üyeler</a>`, esc(p.name)])}
  <div class="profile-card page-card" style="--rank-color:${r.cur.color}">
    <div class="profile-cover">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>
    <div class="profile-head">
    <div class="profile-avatar rank-ring" style="--rank-color:${r.cur.color}">${avatar(p.name, p.avatar)}</div>
    <div class="profile-main">
      <h1>${esc(p.name)} <span class="badge${role.cls}">${role.label}</span>${selfBan ? `<span class="badge banned">Banlı</span>` : ""}${rankChip(p, { full: true, big: true })}${secret ? `<span class="rank secret" title="Easter egg">GİZLİ AVCİ</span>` : ""}</h1>
      <div class="profile-meta">
        <span>Katılım: ${esc(joinDate(p.createdAt))}</span>
        ${p.location ? `<span>Konum: ${esc(p.location)}</span>` : ""}
        ${website ? `<a href="${esc(website)}" target="_blank" rel="noopener noreferrer">${esc(website.replace(/^https?:\/\//i, ""))}</a>` : ""}
      </div>
      <p class="profile-bio${p.bio ? "" : " muted"}">${p.bio ? esc(p.bio) : "Henüz bir biyografi eklenmemiş."}</p>
      <div class="profile-stats">
        <div><b>${nfmt(p.topicCount)}</b><span>konu</span></div>
        <div><b>${nfmt(p.replyCount)}</b><span>mesaj</span></div>
        <div><b>${nfmt(r.score)}</b><span>puan</span></div>
      </div>
      <div class="rank-panel" style="--rank-color:${r.cur.color}">
        <div class="rank-panel-top"><b>${esc(r.cur.name)}</b><span>Lv${r.lvl} · ${nfmt(r.score)} puan</span></div>
        <p>${esc(r.cur.desc)}</p>
        <div class="rank-bar"><span style="width:${r.prog}%"></span></div>
        <div class="rank-foot">${r.next ? `Sonraki rütbe <b>${esc(r.next.name)}</b> · ${nfmt(r.toNext)} puan kaldı` : `En yüksek rütbedesin.`} <a href="#/rutbeler">Tüm rütbeler</a></div>
      </div>
      <div class="profile-actions">
        ${isSelf ? `<a class="btn primary sm" href="#/ayarlar">Profili düzenle</a>` : (state.user ? `<a class="btn primary sm" href="#/mesajlar/${encodeURIComponent(id)}">Mesaj gönder</a>` : "")}
        <button type="button" class="btn ghost sm" id="shareProfile">Profili paylaş</button>
      </div>
      ${selfBan ? `<p class="ban-inline">Hesabın askıya alındı${state.ban.reason ? ": " + esc(state.ban.reason) : "."} Bitiş: ${esc(state.ban.until ? fullDate(state.ban.until) : "süresiz")}.</p>` : ""}
    </div>
    </div>
  </div>
  ${isSelf ? (() => {
    const checks = [
      String(p.name || "").trim().length >= 2, !!p.avatar, !!p.banner,
      !!p.bio, !!p.location, !!p.website, !!p.signature
    ];
    const pct = Math.round(checks.filter(Boolean).length / checks.length * 100);
    return pct < 100 ? `<div class="profile-tip"><span>Profilin %${pct} tamamlandı. Banner, avatar ve detaylarla profili güçlendir.</span><a class="btn ghost sm" href="#/ayarlar">Tamamla</a></div>` : "";
  })() : ""}
  ${p.signature ? `<div class="page-card sig-card"><h3>İmza</h3><div class="prose">${plainToHtml(p.signature)}</div></div>` : ""}
  <section class="block">
    <div class="block-head"><h2>${esc(p.name)} kullanıcısının konuları</h2><span class="sub-count">${nfmt(topics.length)} konu</span></div>
    ${topics.map(topicRow).join("") || emptyBox("Henüz konu açmamış.")}
  </section>`;
  renderFoot();
  const shareBtn = document.getElementById("shareProfile");
  if (shareBtn) shareBtn.onclick = async () => {
    const link = location.href.split("#")[0] + "#/uye/" + encodeURIComponent(id);
    try { await navigator.clipboard.writeText(link); toast("Profil bağlantısı kopyalandı."); }
    catch { toast("Bağlantı kopyalanamadı; adres çubuğundan paylaşabilirsin.", true); }
  };
}

/* ==================== mesajlar (DM) ==================== */
const dmTime = ts => {
  if (!ts) return "";
  const d = new Date(Number(ts));
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return same
    ? d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
};
function dmThreadListHtml() {
  if (!state.user) return "";
  const rows = state.dmThreads.filter(t => dmPeerOf(t));
  if (!rows.length) return `<p class="dm-empty-mini">Henüz sohbet yok. Aşağıdan bir üyeyi arayıp mesaj gönder.</p>`;
  return rows.map(t => {
    const peer = dmPeerOf(t);
    const p = state.profiles[peer] || {};
    const name = dmPeerName(t, peer);
    const unread = !!(t.lastAt && t.lastSender && t.lastSender !== state.user.uid && Number(t.lastAt) > dmReadAt(t.id));
    return `<a class="dm-thread${currentView.name === "messages" && currentView.uid === peer ? " on" : ""}${unread ? " unread" : ""}" href="#/mesajlar/${encodeURIComponent(peer)}">
      ${avatar(name, p.avatar)}
      <span class="dm-thread-main"><b>${esc(name)}</b><small>${esc(t.lastMessage || "Yeni sohbet")}</small></span>
      <span class="dm-thread-side">${t.lastAt ? `<small>${timeAgo(t.lastAt)}</small>` : ""}${unread ? `<i class="dm-dot"></i>` : ""}</span>
    </a>`;
  }).join("");
}
function dmMessagesHtml() {
  if (!state.dmMessages.length) {
    return `<div class="dm-start"><span>💬</span><b>Sohbetin başı</b><p>İlk mesajı sen yaz; mesajlar anlık olarak karşı tarafa iletilir.</p></div>`;
  }
  return state.dmMessages.map(m => {
    const own = m.authorUid === state.user.uid;
    const p = state.profiles[m.authorUid] || {};
    const name = own ? ((myProfile() || {}).name || "Sen") : (m.authorName || p.name || "Üye");
    return `<div class="dm-msg${own ? " me" : ""}">
      ${own ? "" : avatar(name, p.avatar)}
      <div class="dm-bubble">
        <div class="dm-msg-meta"><b>${own ? "Sen" : esc(name)}</b><span>${esc(dmTime(m.createdAt))}</span></div>
        <div class="dm-msg-body">${plainToHtml(m.body)}</div>
      </div>
    </div>`;
  }).join("");
}
function stopDmMessagesWatch() {
  if (dmMessagesUnsub) { dmMessagesUnsub(); dmMessagesUnsub = null; }
  dmPeerUid = "";
  if (currentView.name !== "messages") state.dmMessages = [];
}
function startDmMessagesWatch(tid, peer) {
  stopDmMessagesWatch();
  dmPeerUid = peer;
  state.dmMessages = [];
  if (!tid || !backend || !backend.watchDmMessages) return;
  dmMessagesUnsub = backend.watchDmMessages(tid, list => {
    if (dmPeerUid !== peer || currentView.name !== "messages" || currentView.uid !== peer) return;
    state.dmMessages = list || [];
    paintDmMessages();
  }, () => syncDataError());
}
function paintDmMessages() {
  const box = document.getElementById("dmMessages");
  if (!box) return;
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 100;
  box.innerHTML = dmMessagesHtml();
  if (near || state.dmMessages.length <= 1) box.scrollTop = box.scrollHeight;
  const t = state.dmThreads.find(x => dmPeerOf(x) === dmPeerUid);
  if (t && t.lastAt) {
    dmMarkRead(t.id, t.lastAt);
    renderNotifBox();
    refreshDmThreadList();
  }
}
function dmSearchResultsHtml(q) {
  const term = String(q || "").trim().toLowerCase();
  if (!term || !state.user) return "";
  const rows = state.dmUsers
    .filter(u => u.uid !== state.user.uid && ((u.name || "").toLowerCase().includes(term) || String(u.uid).toLowerCase().includes(term)))
    .slice(0, 8);
  if (!rows.length) return `<p class="dm-search-empty">Üye bulunamadı.</p>`;
  return rows.map(u => `<a class="dm-search-hit" href="#/mesajlar/${encodeURIComponent(u.uid)}">
    ${avatar(u.name, u.avatar)}
    <span><b>${esc(u.name || "Üye")}</b><small>${u.guest ? "Misafir" : "Üye"}</small></span>
  </a>`).join("");
}
async function renderMessages(uid) {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Mesajlar</h1><p>Mesajlaşmak için giriş yap ya da misafir olarak devam et.</p><button class="btn primary" data-act="open-auth">Giriş yap / Kayıt ol</button></div>`;
    renderFoot();
    return;
  }
  if (uid && uid === state.user.uid) { location.hash = "#/mesajlar"; return; }
  app.innerHTML = `<p class="skeleton">Mesajlar hazırlanıyor…</p>`;

  try { state.dmUsers = (await backend.listUsers()) || []; } catch {}
  let peer = "";
  if (uid) {
    let p = state.profiles[uid] || null;
    if (!p) { try { p = await backend.getProfile(uid); } catch {} }
    if (currentView.name !== "messages" || currentView.uid !== uid) return;
    if (!p) {
      app.innerHTML = `${crumbs([`<a href="#/mesajlar">Mesajlar</a>`, "Sohbet"])}${notFound("Üye bulunamadı.")}`;
      renderFoot();
      return;
    }
    state.profiles[uid] = p;
    peer = uid;
    try { await backend.ensureDmThread(uid); }
    catch (e) {
      if (currentView.name !== "messages" || currentView.uid !== uid) return;
      app.innerHTML = `${crumbs([`<a href="#/mesajlar">Mesajlar</a>`, "Sohbet"])}
        <div class="page-card"><p class="empty">Sohbet açılamadı: ${esc(e.message || "bilinmeyen hata")}. <a href="#/mesajlar" style="color:var(--link)">Mesajlara dön</a></p></div>`;
      renderFoot();
      return;
    }
  }
  if (currentView.name !== "messages" || currentView.uid !== (uid || "")) return;
  const peerProfile = peer ? (state.profiles[peer] || {}) : {};
  const peerName = peerProfile.name || "Üye";
  const thread = peer ? state.dmThreads.find(t => dmPeerOf(t) === peer) : null;
  if (thread) dmMarkRead(thread.id, thread.lastAt);
  await ensureProfiles(state.dmThreads.map(dmPeerOf).filter(Boolean));
  if (currentView.name !== "messages" || currentView.uid !== (uid || "")) return;

  app.innerHTML = `${crumbs(["Mesajlar"])}
  <div class="dm-layout">
    <aside class="dm-side">
      <div class="dm-side-head"><b>Sohbetler</b><span>${nfmt(state.dmThreads.filter(t => dmPeerOf(t)).length)}</span></div>
      <div class="dm-thread-list" id="dmThreadList">${dmThreadListHtml()}</div>
      <div class="dm-search-wrap">
        <input id="dmSearch" type="search" maxlength="40" placeholder="Üye ara..." autocomplete="off">
        <div class="dm-search-results" id="dmSearchResults"></div>
      </div>
    </aside>
    <section class="dm-main">
      ${peer ? `<header class="dm-head">
        <a class="dm-back" href="#/mesajlar" aria-label="Geri">←</a>
        ${avatar(peerName, peerProfile.avatar)}
        <div class="dm-head-main"><b>${esc(peerName)}</b><small>${peerProfile.guest ? "Misafir üye" : "Canlı mesajlaşma"}</small></div>
        <a class="btn ghost sm" href="#/uye/${encodeURIComponent(peer)}">Profil</a>
      </header>
      <div class="dm-messages" id="dmMessages">${dmMessagesHtml()}</div>
      <form class="dm-composer" id="dmForm">
        <textarea id="dmBody" rows="2" maxlength="4000" placeholder="Mesaj yaz... (Enter gönderir, Shift+Enter alt satır)"></textarea>
        <button class="btn primary" type="submit">Gönder</button>
      </form>` : `<div class="dm-empty">
        <span>💬</span><h2>Mesajlar</h2>
        <p>Soldaki sohbetlerden birini seç ya da üye arayarak yeni bir sohbet başlat.</p>
        <a class="btn ghost" href="#/uyeler">Üyelere göz at</a>
      </div>`}
    </section>
  </div>`;
  renderFoot();
  renderNotifBox();

  const search = document.getElementById("dmSearch");
  const results = document.getElementById("dmSearchResults");
  if (search && results) {
    search.addEventListener("input", () => { results.innerHTML = dmSearchResultsHtml(search.value); });
    search.addEventListener("focus", () => { results.innerHTML = dmSearchResultsHtml(search.value); });
  }
  if (peer) {
    const tid = thread ? thread.id : dmThreadId(state.user.uid, peer);
    startDmMessagesWatch(tid, peer);
    const form = document.getElementById("dmForm");
    const body = document.getElementById("dmBody");
    if (form && body) {
      body.focus();
      body.addEventListener("keydown", ev => {
        if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
          ev.preventDefault();
          if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true }));
        }
      });
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        const text = body.value.trim();
        if (!text) return;
        if (text.length > 4000) return toast("Mesaj en fazla 4.000 karakter olabilir.", true);
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          const sentTid = await backend.sendDm(peer, text);
          body.value = "";
          if (!dmMessagesUnsub) startDmMessagesWatch(sentTid, peer);
          body.focus();
        } catch (e) {
          toast(e.message || "Mesaj gönderilemedi.", true);
        } finally { btn.disabled = false; }
      });
    }
  }
}

/* ==================== topluluklar ==================== */
const SERVER_ROLE_LABEL = { owner: "Kurucu", admin: "Yönetici", member: "Üye" };
const ROLE_WEIGHT = { owner: 0, admin: 1, member: 2 };
const serverChannelReadKey = (sid, cid) => "da.chRead." + ((state.user || {}).uid || "") + "." + sid + "." + cid;
const serverChannelReadAt = (sid, cid) => { try { return Number(localStorage.getItem(serverChannelReadKey(sid, cid))) || 0; } catch { return 0; } };
function serverMemberSort(a, b) {
  return (ROLE_WEIGHT[a.role] ?? 9) - (ROLE_WEIGHT[b.role] ?? 9) || String(a.name || "").localeCompare(String(b.name || ""), "tr");
}
function serverChannelListHtml() {
  if (!state.server) return "";
  const text = state.serverChannels.filter(c => c.type !== "voice");
  const voice = state.serverChannels.filter(c => c.type === "voice");
  const unreadOf = c => {
    const at = Number(c.lastMessageAt) || 0;
    return !!(at && c.lastSender && c.lastSender !== state.user.uid && at > serverChannelReadAt(state.server.id, c.id));
  };
  const textRows = text.map(c => `<a class="srv-channel${c.id === state.serverChannelId ? " on" : ""}${unreadOf(c) ? " unread" : ""}" href="#/sunucu/${encodeURIComponent(state.server.id)}/${encodeURIComponent(c.id)}">
    <span class="srv-channel-ico">#</span><span class="srv-channel-name">${esc(c.name)}</span>${unreadOf(c) ? `<i class="dm-dot"></i>` : ""}
  </a>`).join("");
  const voiceRows = voice.map(c => `<span class="srv-channel soon" title="Sesli kanallar ikinci aşamada geliyor">
    <span class="srv-channel-ico">🔊</span><span class="srv-channel-name">${esc(c.name)}</span><small>yakında</small>
  </span>`).join("");
  return `${textRows ? `<div class="srv-group"><span class="srv-group-head">Metin kanalları</span>${textRows}</div>` : ""}
    ${voiceRows ? `<div class="srv-group"><span class="srv-group-head">Ses kanalları</span>${voiceRows}</div>` : ""}
    ${!textRows && !voiceRows ? `<p class="srv-empty-mini">Henüz kanal yok.</p>` : ""}`;
}
function serverMembersHtml() {
  if (!state.server) return "";
  const me = state.user.uid;
  const myRole = state.server.myRole || "member";
  const owner = myRole === "owner";
  const admin = owner || myRole === "admin";
  return [...state.serverMembers].sort(serverMemberSort).map(m => {
    const p = state.profiles[m.uid] || {};
    const name = p.name || m.name || "Üye";
    const targetRole = m.role || "member";
    const canEdit = (owner && targetRole !== "owner") || (myRole === "admin" && targetRole === "member");
    const canKick = (owner && targetRole !== "owner" && m.uid !== me) || (myRole === "admin" && targetRole === "member");
    return `<div class="srv-member">
      ${avatar(name, p.avatar)}
      <span class="srv-member-main"><b>${esc(name)}</b>
        ${canEdit ? `<select class="role-select" data-role-select data-sid="${esc(state.server.id)}" data-uid="${esc(m.uid)}">
          <option value="member"${targetRole === "member" ? " selected" : ""}>Üye</option>
          <option value="admin"${targetRole === "admin" ? " selected" : ""}>Yönetici</option>
        </select>` : `<span class="srv-role ${esc(targetRole)}">${SERVER_ROLE_LABEL[targetRole] || "Üye"}</span>`}
      </span>
      ${canKick ? `<button type="button" class="srv-kick" data-act="kick-member" data-sid="${esc(state.server.id)}" data-uid="${esc(m.uid)}" title="Sunucudan çıkar">×</button>` : ""}
    </div>`;
  }).join("") || `<p class="srv-empty-mini">Üye listesi boş.</p>`;
}
function serverMessagesHtml() {
  if (!state.serverMessages.length) {
    return `<div class="srv-start"><span>#</span><b>Kanalın başı</b><p>Bu kanalda ilk mesajı sen yaz.</p></div>`;
  }
  const myUid = state.user.uid;
  const manager = ["owner", "admin"].includes((state.server || {}).myRole || "");
  return state.serverMessages.map(m => {
    const p = state.profiles[m.authorUid] || {};
    const name = p.name || m.authorName || "Üye";
    const canDel = manager || m.authorUid === myUid;
    return `<div class="srv-msg${m.authorUid === myUid ? " me" : ""}">
      ${avatar(name, p.avatar)}
      <div class="srv-msg-main">
        <div class="srv-msg-meta"><b>${esc(name)}</b><span>${esc(fullDate(m.createdAt))}</span>
          ${canDel ? `<button type="button" class="srv-msg-del" data-act="del-channel-msg" data-sid="${esc(state.server.id)}" data-cid="${esc(state.serverChannelId)}" data-id="${esc(m.id)}" title="Mesajı sil">×</button>` : ""}
        </div>
        <div class="srv-msg-body">${plainToHtml(m.body)}</div>
      </div>
    </div>`;
  }).join("");
}
function paintServerChannels() {
  const box = document.getElementById("serverChannelList");
  if (!box) return;
  box.innerHTML = serverChannelListHtml();
}
function paintServerMembers() {
  const box = document.getElementById("serverMemberList");
  if (box) box.innerHTML = serverMembersHtml();
  const count = document.getElementById("serverMemberCount");
  if (count) count.textContent = nfmt(state.serverMembers.length);
}
function paintServerMessages() {
  const box = document.getElementById("serverMessages");
  if (!box) return;
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 100;
  box.innerHTML = serverMessagesHtml();
  if (near || state.serverMessages.length <= 1) box.scrollTop = box.scrollHeight;
  if (state.server && state.serverChannelId) {
    const last = state.serverMessages[state.serverMessages.length - 1];
    try { localStorage.setItem(serverChannelReadKey(state.server.id, state.serverChannelId), String((last && last.createdAt) || Date.now())); } catch {}
    paintServerChannels();
  }
}
function clearServerWatch() {
  serverUnsubs.forEach(fn => { try { fn(); } catch {} });
  serverUnsubs = [];
  if (serverChannelUnsub) { try { serverChannelUnsub(); } catch {} serverChannelUnsub = null; }
  state.server = null;
  state.serverChannels = [];
  state.serverMembers = [];
  state.serverMessages = [];
  state.serverChannelId = "";
}
function stopServerChannelWatch() {
  if (serverChannelUnsub) { try { serverChannelUnsub(); } catch {} serverChannelUnsub = null; }
}
function startServerChannelWatch(sid, cid) {
  stopServerChannelWatch();
  state.serverMessages = [];
  const box = document.getElementById("serverMessages");
  if (box) box.innerHTML = `<p class="skeleton">Mesajlar yükleniyor…</p>`;
  if (!cid || !backend || !backend.watchChannelMessages) return;
  serverChannelUnsub = backend.watchChannelMessages(sid, cid, list => {
    if (currentView.name !== "server" || currentView.sid !== sid || state.serverChannelId !== cid) return;
    state.serverMessages = list || [];
    paintServerMessages();
  }, () => syncDataError());
}
function startServerWatch(sid) {
  serverUnsubs.push(backend.watchServerChannels(sid, list => {
    if (currentView.name !== "server" || currentView.sid !== sid) return;
    state.serverChannels = list || [];
    paintServerChannels();
    if (state.serverChannelId && !state.serverChannels.some(c => c.id === state.serverChannelId)) {
      const first = state.serverChannels.find(c => c.type === "text");
      location.hash = "#/sunucu/" + encodeURIComponent(sid) + (first ? "/" + encodeURIComponent(first.id) : "");
    }
  }, () => syncDataError()));
  serverUnsubs.push(backend.watchServerMembers(sid, list => {
    if (currentView.name !== "server" || currentView.sid !== sid) return;
    state.serverMembers = list || [];
    ensureProfiles(state.serverMembers.map(m => m.uid)).then(() => paintServerMembers());
    paintServerMembers();
  }, () => syncDataError()));
}
function bindServerJoinForm(returnSid) {
  const form = document.getElementById("serverJoinForm");
  if (!form) return;
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const input = document.getElementById("serverCode");
    const code = input.value.trim();
    if (code.length < 4) return toast("Davet kodu geçersiz.", true);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const sid = await backend.joinServerByCode(code);
      toast("Topluluğa katıldın.");
      location.hash = "#/sunucu/" + encodeURIComponent(sid);
    } catch (e) {
      toast(e.message || "Katılınamadı.", true);
    } finally { btn.disabled = false; }
  });
}
async function renderServers() {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Topluluklar</h1><p>Sunuculara katılmak ve kendi topluluğunu açmak için giriş yap.</p><button class="btn primary" data-act="open-auth">Giriş yap / Kayıt ol</button></div>`;
    renderFoot();
    return;
  }
  app.innerHTML = `<p class="skeleton">Topluluklar yükleniyor…</p>`;
  let mine = [], pub = [];
  try { [mine, pub] = await Promise.all([backend.listMyServers(), backend.listPublicServers()]); } catch {}
  if (currentView.name !== "servers") return;
  state.myServers = mine || [];
  state.publicServers = pub || [];
  syncDataError();
  const myIds = new Set(state.myServers.map(s => s.id));
  const publicRows = state.publicServers.filter(s => !myIds.has(s.sid || s.id));
  app.innerHTML = `${crumbs(["Topluluklar"])}
  <div class="page-head"><div><h1>Topluluklar</h1><div class="sub">Kendi sunucunu aç, davet koduyla katıl veya sohbet et.</div></div></div>
  <div class="srv-create-grid">
    <form class="page-card srv-form" id="serverCreateForm">
      <h2>Yeni topluluk</h2>
      <p class="hint">Sunucu açınca #genel ve #sohbet kanalları hazır gelir.</p>
      <div class="field"><label for="serverName">Topluluk adı</label><input id="serverName" maxlength="40" placeholder="örn. Donanım Avcıları" required></div>
      <label class="check-row"><input type="checkbox" id="serverPublic"> Herkese açık vitrinde göster</label>
      <button class="btn primary" type="submit">Topluluğu oluştur</button>
    </form>
    <form class="page-card srv-form" id="serverJoinForm">
      <h2>Davet koduyla katıl</h2>
      <p class="hint">Arkadaşının paylaştığı 8 karakterlik kodu gir.</p>
      <div class="field"><label for="serverCode">Davet kodu</label><input id="serverCode" maxlength="12" placeholder="AB12CD34" autocomplete="off" required></div>
      <button class="btn" type="submit">Topluluğa katıl</button>
    </form>
  </div>
  <section class="block">
    <div class="block-head"><h2>Sunucuların</h2><span class="sub-count">${nfmt(state.myServers.length)}</span></div>
    <div class="srv-grid">${state.myServers.map(s => `<a class="srv-card" href="#/sunucu/${encodeURIComponent(s.id)}">
      <span class="srv-ico" style="--c:${esc(s.color || avatarColor(s.name))}">${esc(s.icon || initials(s.name))}</span>
      <span class="srv-card-main"><b>${esc(s.name)}</b><small>${SERVER_ROLE_LABEL[s.myRole] || "Üye"} · ${s.public ? "Açık" : "Davetli"}</small></span>
      <span class="srv-card-go">Aç →</span>
    </a>`).join("") || emptyBox("Henüz bir topluluğa katılmadın. Yukarıdan oluştur veya davet koduyla katıl.")}</div>
  </section>
  ${publicRows.length ? `<section class="block">
    <div class="block-head"><h2>Keşfet</h2><span class="sub-count">${nfmt(publicRows.length)} açık topluluk</span></div>
    <div class="srv-grid">${publicRows.map(s => `<div class="srv-card">
      <span class="srv-ico" style="--c:${esc(s.color || avatarColor(s.name))}">${esc(s.icon || initials(s.name))}</span>
      <span class="srv-card-main"><b>${esc(s.name)}</b><small>Kurucu: ${esc(s.ownerName || "Üye")} · Açık topluluk</small></span>
      <button class="btn primary sm" data-act="join-public" data-id="${esc(s.sid || s.id)}">Katıl</button>
    </div>`).join("")}</div>
  </section>` : ""}`;
  renderFoot();
  const createForm = document.getElementById("serverCreateForm");
  createForm.addEventListener("submit", async ev => {
    ev.preventDefault();
    const name = document.getElementById("serverName").value.trim();
    const isPublic = document.getElementById("serverPublic").checked;
    if (name.length < 2) return toast("Topluluk adı en az 2 karakter olmalı.", true);
    const btn = createForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const sid = await backend.createServer({ name, isPublic });
      toast("Topluluk oluşturuldu.");
      location.hash = "#/sunucu/" + encodeURIComponent(sid);
    } catch (e) {
      toast(saveErrorText(e, "Topluluk oluşturulamadı."), true);
    } finally { btn.disabled = false; }
  });
  bindServerJoinForm();
}
async function renderServer(sid, cid) {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Topluluk</h1><p>Sunucuyu görmek için giriş yap.</p><button class="btn primary" data-act="open-auth">Giriş yap / Kayıt ol</button></div>`;
    renderFoot();
    return;
  }
  clearServerWatch();
  if (!sid) {
    app.innerHTML = `${crumbs([`<a href="#/topluluklar">Topluluklar</a>`, "Sunucu"])}${notFound("Sunucu bulunamadı.")}`;
    renderFoot();
    return;
  }
  app.innerHTML = `<p class="skeleton">Sunucu yükleniyor…</p>`;
  let s = null;
  try { s = await backend.getServer(sid); } catch {}
  if (currentView.name !== "server" || currentView.sid !== sid) return;
  if (!s) {
    app.innerHTML = `${crumbs([`<a href="#/topluluklar">Topluluklar</a>`, "Sunucu"])}
      <div class="page-card login-cta">
        <h1 style="font-size:1.3rem">Bu sunucuya erişimin yok</h1>
        <p>Sunucu davetli olabilir. Davet kodunu girerek katılabilirsin.</p>
        <form class="form" id="serverJoinForm" style="max-width:22rem;margin:0 auto;text-align:left">
          <div class="field"><label for="serverCode">Davet kodu</label><input id="serverCode" maxlength="12" placeholder="AB12CD34" autocomplete="off" required></div>
          <button class="btn primary" type="submit">Katıl</button>
        </form>
        <p style="margin-top:.9rem"><a href="#/topluluklar" style="color:var(--link)">Topluluklara dön</a></p>
      </div>`;
    renderFoot();
    bindServerJoinForm(sid);
    return;
  }
  state.server = s;
  let channels = [], members = [];
  try { [channels, members] = await Promise.all([backend.listServerChannels(sid), backend.listServerMembers(sid)]); } catch {}
  if (currentView.name !== "server" || currentView.sid !== sid) return;
  state.serverChannels = channels || [];
  state.serverMembers = members || [];
  ensureProfiles(state.serverMembers.map(m => m.uid)).then(() => paintServerMembers());
  const textChannels = state.serverChannels.filter(c => c.type !== "voice");
  let selected = textChannels.find(c => c.id === cid) || textChannels[0] || null;
  state.serverChannelId = selected ? selected.id : "";
  const myRole = s.myRole || "member";
  const manager = myRole === "owner" || myRole === "admin";
  const owner = myRole === "owner";
  app.innerHTML = `${crumbs([`<a href="#/topluluklar">Topluluklar</a>`, esc(s.name)])}
  <div class="server-shell">
    <aside class="server-side">
      <div class="server-side-head">
        <span class="srv-ico big" style="--c:${esc(s.color || avatarColor(s.name))}">${esc(s.icon || initials(s.name))}</span>
        <span class="server-side-main"><b>${esc(s.name)}</b><small>${SERVER_ROLE_LABEL[myRole] || "Üye"} · ${s.public ? "Açık" : "Davetli"}</small></span>
      </div>
      <div class="server-invite"><code>${esc(s.inviteCode || "—")}</code><button type="button" class="btn ghost sm" data-act="copy-invite" data-code="${esc(s.inviteCode || "")}">Kopyala</button></div>
      <div class="srv-side-actions">${manager ? `<button type="button" class="btn ghost sm" data-act="add-channel" data-sid="${esc(sid)}">+ Kanal</button>` : ""}</div>
      <div class="srv-channel-groups" id="serverChannelList">${serverChannelListHtml()}</div>
      <div class="srv-side-foot">
        <a class="btn ghost sm" href="#/topluluklar">← Topluluklar</a>
        ${owner ? `<button type="button" class="btn danger sm" data-act="delete-server" data-id="${esc(sid)}">Sunucuyu sil</button>` : `<button type="button" class="btn ghost sm" data-act="leave-server" data-id="${esc(sid)}">Ayrıl</button>`}
      </div>
    </aside>
    <section class="server-main">
      ${selected ? `<header class="srv-head"><div><b># ${esc(selected.name)}</b><small>Metin kanalı · ${nfmt(state.serverMembers.length)} üye</small></div>
        <div class="srv-head-actions"><span class="srv-live">● canlı</span>${manager ? `<button type="button" class="btn ghost sm" data-act="del-channel" data-sid="${esc(sid)}" data-cid="${esc(selected.id)}">Kanalı sil</button>` : ""}</div></header>
        <div class="srv-messages" id="serverMessages"><p class="skeleton">Mesajlar yükleniyor…</p></div>
        ${isBanned()
          ? `<div class="srv-composer banned"><p>Hesabın askıya alındı; mesaj yazamazsın.</p></div>`
          : `<form class="srv-composer" id="serverForm">
              <textarea id="serverBody" rows="2" maxlength="4000" placeholder="#${esc(selected.name)} kanalına mesaj yaz... (Enter gönderir)"></textarea>
              <button class="btn primary" type="submit">Gönder</button>
            </form>`}` : `<div class="srv-nochannel"><span>#</span><p>Henüz metin kanalı yok.${manager ? " Soldaki “+ Kanal” düğmesiyle bir kanal aç." : " Yöneticinin kanal açmasını bekle."}</p></div>`}
    </section>
    <aside class="server-members-panel">
      <div class="srv-members-head"><b>Üyeler</b><span id="serverMemberCount">${nfmt(state.serverMembers.length)}</span></div>
      <div class="srv-member-list" id="serverMemberList">${serverMembersHtml()}</div>
    </aside>
  </div>`;
  renderFoot();
  startServerWatch(sid);
  if (selected) {
    startServerChannelWatch(sid, selected.id);
    const form = document.getElementById("serverForm");
    const body = document.getElementById("serverBody");
    if (form && body) {
      body.focus();
      body.addEventListener("keydown", ev => {
        if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
          ev.preventDefault();
          if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true }));
        }
      });
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        const text = body.value.trim();
        if (!text) return;
        if (text.length > 4000) return toast("Mesaj en fazla 4.000 karakter olabilir.", true);
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          await backend.sendChannelMessage(sid, selected.id, text);
          body.value = "";
          body.focus();
        } catch (e) {
          toast(e.message || "Mesaj gönderilemedi.", true);
        } finally { btn.disabled = false; }
      });
    }
  }
}

/* ==================== hesap ayarları ==================== */
function renderSettings() {
  if (!state.user) {
    app.innerHTML = `<div class="page-card login-cta"><h1 style="font-size:1.3rem">Hesap ayarları</h1><p>Profili düzenlemek için giriş yap.</p><button class="btn primary" data-act="open-auth">Giriş yap / Kayıt ol</button></div>`;
    renderFoot();
    return;
  }
  const p = myProfile();
  const bannerSrc = imgSrc(p.banner);
  app.innerHTML = `${crumbs(["Hesap ayarları"])}
  <div class="page-head"><div><h1>Hesap ayarları</h1><div class="sub">Banner, avatar, biyografi ve imza — hepsi dosyadan</div></div></div>
  <div class="settings-grid">
    <div class="page-card">
      <form class="form" id="profileForm" data-profile="${state.profile ? 1 : 0}">
        <div class="settings-preview">
          <div class="banner-preview" id="bannerPrev">
            <img id="bannerPrevImg" alt=""${bannerSrc ? ` src="${esc(bannerSrc)}"` : " hidden"}>
          </div>
          <div class="settings-preview-row">
            <span id="avPrev">${avatar(p.name, p.avatar)}</span>
            <div class="settings-preview-main">
              <b id="namePrev">${esc(p.name || "?")}</b>
              <small class="hint">JPG, PNG, WEBP veya GIF yükle. Görseller otomatik küçültülür; bağlantı gerekmez.</small>
            </div>
          </div>
          <div class="profile-fill" aria-hidden="true"><span id="fillBar"></span></div>
          <small class="hint" id="fillText">Profil doluluğu</small>
        </div>
        <div class="form-grid">
          <div class="field"><label for="pName">Görünen ad *</label><input id="pName" maxlength="40" value="${esc(p.name || "")}" required></div>
        </div>
        <div class="media-field">
          <div class="field">
            <label>Banner <span class="hint">(1600×640 önerilir)</span></label>
            <div class="media-actions">
              <label class="btn ghost sm">Dosya seç<input type="file" id="pBannerFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
              <button type="button" class="btn ghost sm" id="pBannerClear">Kaldır</button>
            </div>
          </div>
          <div class="field">
            <label>Avatar <span class="hint">(kare görsel)</span></label>
            <div class="media-actions">
              <label class="btn ghost sm">Dosya seç<input type="file" id="pAvatarFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
              <button type="button" class="btn ghost sm" id="pAvatarClear">Kaldır</button>
            </div>
          </div>
        </div>
        <div class="field"><label for="pBio">Biyografi</label><textarea id="pBio" maxlength="400" style="min-height:6rem" placeholder="Kendinden kısaca bahset">${esc(p.bio || "")}</textarea></div>
        <div class="form-grid">
          <div class="field"><label for="pLocation">Konum</label><input id="pLocation" maxlength="60" value="${esc(p.location || "")}" placeholder="İstanbul, Türkiye"></div>
          <div class="field"><label for="pWebsite">Web sitesi</label><input id="pWebsite" maxlength="200" value="${esc(p.website || "")}" placeholder="https://ornek.com"></div>
        </div>
        <div class="field"><label for="pSignature">İmza (mesajlarının altında görünür)</label><textarea id="pSignature" maxlength="300" style="min-height:5rem" placeholder="Kısa bir imza">${esc(p.signature || "")}</textarea></div>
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
  const bioI = document.getElementById("pBio");
  const locI = document.getElementById("pLocation");
  const webI = document.getElementById("pWebsite");
  const sigI = document.getElementById("pSignature");
  const avPrev = document.getElementById("avPrev");
  const namePrev = document.getElementById("namePrev");
  const bannerPrevImg = document.getElementById("bannerPrevImg");
  const fillBar = document.getElementById("fillBar");
  const fillText = document.getElementById("fillText");
  let avatarVal = p.avatar || "";
  let bannerVal = p.banner || "";

  const paint = () => {
    const name = nameI.value.trim() || "?";
    avPrev.innerHTML = avatar(name, avatarVal);
    namePrev.textContent = name;
    const src = imgSrc(bannerVal);
    if (src) { bannerPrevImg.src = src; bannerPrevImg.hidden = false; }
    else { bannerPrevImg.removeAttribute("src"); bannerPrevImg.hidden = true; }
    const checks = [
      nameI.value.trim().length >= 2, !!avatarVal, !!bannerVal,
      !!bioI.value.trim(), !!locI.value.trim(), !!webI.value.trim(), !!sigI.value.trim()
    ];
    const pct = Math.round(checks.filter(Boolean).length / checks.length * 100);
    fillBar.style.width = pct + "%";
    fillText.textContent = `Profil doluluğu %${pct}`;
  };
  nameI.addEventListener("input", paint);
  [bioI, locI, webI, sigI].forEach(el => el.addEventListener("input", paint));

  const bannerFile = document.getElementById("pBannerFile");
  bannerFile.addEventListener("change", async () => {
    const file = bannerFile.files && bannerFile.files[0];
    bannerFile.value = "";
    if (!file) return;
    try {
      bannerVal = await compressImageFile(file, 1600, 640, 0.8, 450000);
      paint();
      toast("Banner hazır; kaydetmeyi unutma.");
    } catch (e) { toast(e.message || "Banner yüklenemedi.", true); }
  });
  const avatarFile = document.getElementById("pAvatarFile");
  avatarFile.addEventListener("change", async () => {
    const file = avatarFile.files && avatarFile.files[0];
    avatarFile.value = "";
    if (!file) return;
    try {
      avatarVal = await compressImageFile(file, 320, 320, 0.85, 80000);
      paint();
      toast("Avatar hazır; kaydetmeyi unutma.");
    } catch (e) { toast(e.message || "Avatar yüklenemedi.", true); }
  });
  document.getElementById("pBannerClear").onclick = () => { bannerVal = ""; paint(); };
  document.getElementById("pAvatarClear").onclick = () => { avatarVal = ""; paint(); };
  paint();

  document.getElementById("copyUid").onclick = async () => {
    try { await navigator.clipboard.writeText(state.user.uid); toast("UID kopyalandı."); }
    catch { toast("Kopyalanamadı; metni elle seçebilirsin.", true); }
  };

  document.getElementById("profileForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const name = nameI.value.trim();
    if (name.length < 2) return toast("Görünen ad en az 2 karakter olmalı.", true);
    if (avatarVal && !imgSrc(avatarVal)) return toast("Avatar görseli geçersiz.", true);
    if (bannerVal && !imgSrc(bannerVal)) return toast("Banner görseli geçersiz.", true);
    let website = webI.value.trim();
    if (website && !/^https?:\/\//i.test(website)) website = "https://" + website;
    if (website && !httpUrl(website)) return toast("Web sitesi geçerli bir adres olmalı.", true);
    const patch = {
      name, avatar: avatarVal, banner: bannerVal, bio: bioI.value.trim(),
      location: locI.value.trim(), website, signature: sigI.value.trim()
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
      toast(saveErrorText(e, "Profil kaydedilemedi."), true);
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
      ${state.mode === "demo" ? `<p style="font-size:.76rem;color:var(--muted2);margin:.1rem 0 0">Demo modu: şifre kontrol edilmez; yalnızca <code>admin@demo.local</code> yönetici sayılır.</p>` : ""}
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
    else if (act === "dismiss-app") {
      ev.preventDefault();
      try { localStorage.setItem("da.androidPromo", "1"); } catch {}
      const promo = document.querySelector(".app-promo");
      if (promo) promo.remove();
    }
    else if (act === "dismiss-ann") {
      ev.preventDefault();
      const text = String((SITE.announcement || {}).text || "").trim();
      try { localStorage.setItem("da.annClosed", text); } catch {}
      const ann = document.querySelector(".ann-banner");
      if (ann) ann.remove();
    }
    else if (act === "reload") { ev.preventDefault(); location.reload(); }
    else if (act === "pin-topic") {
      ev.preventDefault();
      if (!canModerate() || currentView.name !== "topic") return;
      const on = el.dataset.on === "1";
      el.disabled = true;
      await backend.setTopicFlags(el.dataset.id, { pinned: !on });
      if (state.topic && state.topic.id === el.dataset.id) state.topic.pinned = !on;
      toast(on ? "Sabitleme kaldırıldı." : "Konu sabitlendi.");
      route(true);
    }
    else if (act === "lock-topic") {
      ev.preventDefault();
      if (!canModerate() || currentView.name !== "topic") return;
      const on = el.dataset.on === "1";
      el.disabled = true;
      await backend.setTopicFlags(el.dataset.id, { locked: !on });
      if (state.topic && state.topic.id === el.dataset.id) state.topic.locked = !on;
      toast(on ? "Konu kilidi açıldı." : "Konu kilitlendi.");
      route(true);
    }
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
    else if (act === "notif-toggle") {
      ev.preventDefault();
      state.notifOpen = !state.notifOpen;
      renderNotifBox();
    }
    else if (act === "notif-close") {
      ev.preventDefault();
      state.notifOpen = false;
      renderNotifBox();
    }
    else if (act === "notif-open") {
      state.notifOpen = false;
      renderNotifBox();
    }
    else if (act === "notify-enable") {
      ev.preventDefault();
      await enableDesktopNotifications();
    }
    else if (act === "notify-setting") {
      ev.preventDefault();
      toggleDesktopSetting();
    }
    else if (act === "copy-invite") {
      ev.preventDefault();
      const code = el.dataset.code || "";
      if (!code) return;
      try { await navigator.clipboard.writeText(code); toast("Davet kodu kopyalandı: " + code); }
      catch { toast("Davet kodu: " + code, false); }
    }
    else if (act === "join-public") {
      ev.preventDefault();
      if (!state.user) return openAuth("login");
      el.disabled = true;
      try {
        const sid = await backend.joinPublicServer(el.dataset.id);
        toast("Topluluğa katıldın.");
        location.hash = "#/sunucu/" + encodeURIComponent(sid);
      } finally { el.disabled = false; }
    }
    else if (act === "leave-server") {
      ev.preventDefault();
      if (!confirm("Bu topluluktan ayrılmak istediğine emin misin?")) return;
      await backend.leaveServer(el.dataset.id);
      toast("Topluluktan ayrıldın.");
      clearServerWatch();
      location.hash = "#/topluluklar";
    }
    else if (act === "delete-server") {
      ev.preventDefault();
      if (!confirm("Sunucu, tüm kanalları ve mesajlarıyla birlikte kalıcı olarak silinsin mi?")) return;
      await backend.deleteServer(el.dataset.id);
      toast("Sunucu silindi.");
      clearServerWatch();
      location.hash = "#/topluluklar";
    }
    else if (act === "add-channel") {
      ev.preventDefault();
      const name = prompt("Yeni metin kanalı adı (örn. sohbet):");
      if (name == null) return;
      try {
        await backend.createChannel(el.dataset.sid, { name, type: "text" });
        toast("Kanal oluşturuldu.");
      } catch (e) { toast(e.message || "Kanal oluşturulamadı.", true); }
    }
    else if (act === "del-channel") {
      ev.preventDefault();
      if (!confirm("Bu kanal ve içindeki tüm mesajlar silinsin mi?")) return;
      const sid = el.dataset.sid;
      await backend.deleteChannel(sid, el.dataset.cid);
      toast("Kanal silindi.");
      location.hash = "#/sunucu/" + encodeURIComponent(sid);
    }
    else if (act === "kick-member") {
      ev.preventDefault();
      if (!confirm("Bu üye sunucudan çıkarılsın mı?")) return;
      await backend.kickServerMember(el.dataset.sid, el.dataset.uid);
      toast("Üye çıkarıldı.");
    }
    else if (act === "del-channel-msg") {
      ev.preventDefault();
      if (!confirm("Mesaj silinsin mi?")) return;
      await backend.deleteChannelMessage(el.dataset.sid, el.dataset.cid, el.dataset.id);
      toast("Mesaj silindi.");
    }
  } catch (e) {
    toast(e.message || "İşlem başarısız.", true);
  }
});

document.addEventListener("change", async ev => {
  const sel = ev.target.closest("[data-role-select]");
  if (!sel) return;
  const sid = sel.dataset.sid, uid = sel.dataset.uid, role = sel.value;
  sel.disabled = true;
  try {
    await backend.setServerMemberRole(sid, uid, role);
    toast("Rol güncellendi.");
  } catch (e) {
    toast(e.message || "Rol güncellenemedi.", true);
  } finally { sel.disabled = false; }
});

document.addEventListener("click", ev => {
  if (!state.notifOpen || !notifbox) return;
  if (notifbox.contains(ev.target) || ev.target.closest("[data-act^='notif']")) return;
  state.notifOpen = false;
  renderNotifBox();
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
