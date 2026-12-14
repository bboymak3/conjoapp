/* ConjoApp — app.js principal */
const API = '';
const $ = (s) => document.querySelector(s);

// ─── Anti-copia ─────────────────────────────────────────────
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if (e.key === 'PrintScreen' || (e.ctrlKey && e.key === 'p')) {
    e.preventDefault();
    showScreenshotBlock();
  }
});
function showScreenshotBlock() {
  const b = $('#screenshotBlocker');
  if (b) {
    b.classList.add('active');
    setTimeout(() => b.classList.remove('active'), 2000);
  }
}

// ─── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const y = $('#year');
  if (y) y.textContent = new Date().getFullYear();
  loadEvents();
});

async function apiFetch(path) {
  try {
    const res = await fetch(API + path);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  } catch (e) {
    console.error('API:', e);
    return null;
  }
}

async function loadEvents() {
  const grid = $('#eventsGrid');
  if (!grid) return;
  const data = await apiFetch('/api/events');
  const events = data?.events || [];
  if (!events.length) {
    grid.innerHTML = '<div class="empty"><i class="fas fa-camera"></i><p>Aún no hay eventos publicados.</p></div>';
    return;
  }
  grid.innerHTML = events.map(e => `
    <a href="/event/${e.slug}" class="event-card" style="text-decoration:none;">
      <img src="${e.cover_image ? '/api/photos/serve?key=' + encodeURIComponent(e.cover_image) : ''}" 
           alt="${e.title}" class="event-card-img" 
           onerror="this.style.background='var(--gray-bg)';this.src='';">
      <div class="event-card-body">
        <div class="event-card-date">${e.date || ''}</div>
        <div class="event-card-title">${e.title}</div>
        <div class="event-card-info">${e.location || ''} · $${e.price_per_photo || 1} USD/foto</div>
      </div>
    </a>
  `).join('');
}
