/* app.js — ConjoApp landing (tema, escape y botón atrás: ver common.js) */
initExitConfirm('Volverás al navegador o se cerrará la página.', null, () => window.history.back());

// ─── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const y = $('#year'); if (y) y.textContent = new Date().getFullYear();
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
      <a href="/event/${encodeURIComponent(e.slug)}" class="event-card">
        ${e.cover_image ? `<img src="/api/photos/serve?key=${encodeURIComponent(e.cover_image)}" alt="${esc(e.title)}" class="event-card-img" loading="lazy" onerror="this.style.display='none'">` : `<div class="event-card-img" style="display:flex;align-items:center;justify-content:center;"><i class="fas fa-image" style="font-size:2rem;color:var(--text-muted);"></i></div>`}
        <div class="event-card-body">
          <div class="event-card-date">${esc(e.date || '')}</div>
          <div class="event-card-title">${esc(e.title)}</div>
          <div class="event-card-info">${esc(e.location || '')} · $${esc(e.price_per_photo || 1)} USD/foto</div>
        </div>
      </a>
    `).join('');
  } catch (e) {
    grid.innerHTML = '<div class="empty"><i class="fas fa-exclamation-triangle"></i><p>Error al cargar</p></div>';
  }
}
