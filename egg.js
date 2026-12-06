"use strict";
/* DonanımAvcısı — gizli avcı (easter egg) */
(function () {
  const KEY = "da.egg";
  const SECRET = "avci";
  const unlocked = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
  let taps = 0, tapTimer = 0, typed = "";

  function apply() {
    if (!unlocked()) return;
    document.documentElement.classList.add("egg-on");
    if (!document.querySelector(".egg-fab")) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "egg-fab";
      b.title = "Gizli avcı";
      b.setAttribute("aria-label", "Gizli avcı panelini aç");
      b.textContent = "★";
      b.addEventListener("click", open);
      document.body.appendChild(b);
    }
  }

  function open() {
    if (document.querySelector(".egg-overlay")) return;
    const ov = document.createElement("div");
    ov.className = "egg-overlay";
    ov.innerHTML = `<div class="egg-panel" role="dialog" aria-modal="true" aria-label="Gizli avcı">
      <button type="button" class="egg-close" aria-label="Kapat">✕</button>
      <div class="egg-star">★</div>
      <h2>GİZLİ AVCİ</h2>
      <p>Bu paneli buldun. Gerçek bir DonanımAvcısı'sın.</p>
      <p class="egg-code">DA-07-AVCI</p>
      <p>Foruma dönünce profilinde <b>GİZLİ AVCİ</b> rozeti görünecek.</p>
      <div class="egg-acts">
        <a class="btn primary sm" href="forum.html#/rutbeler">Rütbelere bak</a>
        <a class="btn ghost sm" href="forum.html#/uyeler">Üyelere göz at</a>
      </div>
    </div>`;
    ov.addEventListener("click", ev => {
      if (ev.target === ov || ev.target.closest(".egg-close")) ov.remove();
    });
    document.body.appendChild(ov);
    const closeBtn = ov.querySelector(".egg-close");
    if (closeBtn) closeBtn.focus();
  }

  function unlock() {
    const was = unlocked();
    try { localStorage.setItem(KEY, "1"); } catch {}
    apply();
    if (!was && typeof window.__eggReveal === "function") window.__eggReveal();
    open();
  }

  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape") {
      const ov = document.querySelector(".egg-overlay");
      if (ov) { ov.remove(); return; }
    }
    const t = ev.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (ev.key && ev.key.length === 1) {
      typed = (typed + ev.key.toLowerCase()).slice(-SECRET.length);
      if (typed === SECRET) { typed = ""; unlock(); }
    }
  });

  document.addEventListener("click", ev => {
    const foot = ev.target.closest("#foot, .foot");
    if (!foot) return;
    const span = ev.target.closest("span");
    if (!span || !/^©/.test(span.textContent.trim())) return;
    taps++;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { taps = 0; }, 3000);
    if (taps >= 7) { taps = 0; clearTimeout(tapTimer); unlock(); }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", apply);
  } else {
    apply();
  }
})();
