/* app.js — ConjoApp landing + theme + anti-capturas + back button confirm */
const $ = (s) => document.querySelector(s);

// ─── Theme ─────────────────────────────────────────────────
function getTheme() { return localStorage.getItem('conjoapp_theme') || 'dark'; }
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('conjoapp_theme', t);
  const btn = $('#themeBtn');
  if (btn) btn.innerHTML = t === 'dark' ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
}
setTheme(getTheme());

// ─── Anti-capturas reforzada ───────────────────────────────
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  const block = e.key === 'PrintScreen' ||
    (e.ctrlKey && (k === 'p' || k === 's' || k === 'c' || k === 'x' || k === 'u')) ||
    (e.ctrlKey && e.shiftKey && (k === 's' || k === 'i' || k === 'j'));
  if (block) {
    e.preventDefault();
    const b = $('#screenshotBlocker');
    if (b) { b.classList.add('active'); setTimeout(() => b.classList.remove('active'), 2000); }
    return false;
  }
});
// Al ocultar la pestaña (posible screenshot), difuminar contenido
document.addEventListener('visibilitychange', () => {
  const grid = $('#eventsGrid');
  if (grid) grid.style.filter = document.hidden ? 'blur(18px)' : '';
});
// Bloquear menú emergente en touch-hold (móvil)
document.addEventListener('touchstart', e => {
  if (e.target.tagName === 'IMG') { e.target.style.pointerEvents = 'none'; setTimeout(() => { e.target.style.pointerEvents = ''; }, 0); }
}, { passive: true });

// ─── Back button: confirmar antes de salir ─────────────────
history.pushState({ app: 1 }, '', location.href);
window.addEventListener('popstate', () => {
  showExitConfirm();
});
function showExitConfirm() {
  const modal = document.createElement('div');
  modal.id = 'exitModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.innerHTML = `<div style="background:var(--bg-card);border:1px solid var(--green);border-radius:16px;padding:28px 24px;max-width:340px;width:100%;text-align:center;">
    <i class="fas fa-circle-question" style="font-size:2.4rem;color:var(--green);margin-bottom:14px;"></i>
    <h3 style="color:var(--text);font-size:1.1rem;margin-bottom:8px;">¿Realmente deseas salir?</h3>
    <p style="color:var(--text-muted);font-size:0.86rem;margin-bottom:20px;">Volverás al navegador o se cerrará la página.</p>
    <div style="display:flex;gap:10px;">
      <button id="exitNo" style="flex:1;background:var(--green);color:#fff;border:none;padding:12px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-xmark"></i> No, quedarme</button>
      <button id="exitYes" style="flex:1;background:transparent;border:1px solid var(--red);color:var(--red);padding:12px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-door-open"></i> Sí, salir</button>
    </div></div>`;
  document.body.appendChild(modal);
  document.getElementById('exitNo').onclick = () => { modal.remove(); history.pushState({ app: 1 }, '', location.href); };
  document.getElementById('exitYes').onclick = () => { modal.remove(); window.history.back(); };
}

// ─── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const y = $('#year'); if (y) y.textContent = new Date().getFullYear();
  const tb = $('#themeBtn'); if (tb) tb.addEventListener('click', () => setTheme(getTheme() === 'dark' ? 'light' : 'dark'));
  loadEvents();
});

async function loadEvents() {
  const grid = $('#eventsGrid');
  if (!grid) return;
  try {
    const res = await fetch('/api/events');
    const data = await res.json();
    const events = data?.events || [];
    if (!events.length) {
      grid.innerHTML = '<div class="empty"><i class="fas fa-camera"></i><p>Aún no hay eventos publicados.</p></div>';
      return;
    }
    grid.innerHTML = events.map(e => `
      <a href="/event/${e.slug}" class="event-card">
        ${e.cover_image ? `<img src="/api/photos/serve?key=${encodeURIComponent(e.cover_image)}" alt="${e.title}" class="event-card-img" loading="lazy" onerror="this.style.display='none'">` : `<div class="event-card-img" style="display:flex;align-items:center;justify-content:center;"><i class="fas fa-image" style="font-size:2rem;color:var(--text-muted);"></i></div>`}
        <div class="event-card-body">
          <div class="event-card-date">${e.date || ''}</div>
          <div class="event-card-title">${e.title}</div>
          <div class="event-card-info">${e.location || ''} · $${e.price_per_photo || 1} USD/foto</div>
        </div>
      </a>
    `).join('');
  } catch (e) {
    grid.innerHTML = '<div class="empty"><i class="fas fa-exclamation-triangle"></i><p>Error al cargar</p></div>';
  }
}
