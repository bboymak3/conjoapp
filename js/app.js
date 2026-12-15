/* app.js — ConjoApp landing + theme toggle */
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

// ─── Anti-copia ─────────────────────────────────────────────
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if (e.key === 'PrintScreen' || (e.ctrlKey && e.key === 'p')) {
    e.preventDefault();
    const b = $('#screenshotBlocker');
    if (b) { b.classList.add('active'); setTimeout(() => b.classList.remove('active'), 2000); }
  }
});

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
