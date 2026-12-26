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
    const events = (await (await fetch('/api/events')).json())?.events || [];
    const photos = events.reduce((n, e) => n + (e.photo_count || 0), 0);
    $('#stats').innerHTML = `<div class="stat-chip"><i class="fas fa-calendar-days"></i><b>${events.length}</b> evento${events.length === 1 ? '' : 's'}</div>` +
      `<div class="stat-chip"><i class="fas fa-images"></i><b>${photos}</b> foto${photos === 1 ? '' : 's'}</div>` +
      `<div class="stat-chip"><i class="fas fa-mobile-screen-button"></i>Pago móvil</div>`;
    // El banner usa la portada del evento más reciente
    const cover = events.find((e) => e.cover_image)?.cover_image;
    if (cover) $('#bannerBg').style.backgroundImage = `url("/api/photos/serve?key=${encodeURIComponent(cover)}")`;
    if (!events.length) {
      grid.innerHTML = '<div class="empty"><i class="fas fa-camera"></i><p>Pronto habrá nuevos eventos.</p></div>';
      return;
    }
    grid.innerHTML = events.map((e) => `
      <a href="/event/${encodeURIComponent(e.slug)}" class="event-card">
        ${e.cover_image ? `<img src="/api/photos/serve?key=${encodeURIComponent(e.cover_image)}" alt="${esc(e.title)}" class="event-card-img" loading="lazy" onerror="this.style.display='none'">` : '<div class="event-card-ph"><i class="fas fa-camera"></i></div>'}
        <span class="event-card-badge"><i class="fas fa-images"></i> ${esc(e.photo_count || 0)} fotos</span>
        <div class="event-card-body">
          <div class="event-card-date">${esc(e.date || '')}</div>
          <div class="event-card-title">${esc(e.title)}</div>
          <div class="event-card-info">${e.location ? esc(e.location) + ' · ' : ''}$${esc(e.price_per_photo || 1)} por foto</div>
          <div class="event-card-go">Ver fotos <i class="fas fa-chevron-right"></i></div>
        </div>
      </a>`).join('');
  } catch (e) {
    grid.innerHTML = '<div class="empty"><i class="fas fa-exclamation-triangle"></i><p>No se pudieron cargar los eventos</p></div>';
  }
}

// Botón de contacto: usa el WhatsApp del dueño (el mismo que ya ven los clientes al pagar)
brandReady.then(() => {
  if (SITE.whatsapp) { $('#waContact').href = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent('Hola, tengo una consulta sobre mis fotos')}`; $('#contacto').hidden = false; }
});
