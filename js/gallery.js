/* gallery.js — ConjoApp galería + carrito + checkout */
const $ = (s) => document.querySelector(s);
let cart = JSON.parse(localStorage.getItem('conjoapp_cart') || '[]');
let currentEvent = null;
let allPhotos = [];
let currentLightboxPhoto = null;

// ─── Anti-copia ─────────────────────────────────────────────
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if (e.key === 'PrintScreen' || (e.ctrlKey && e.key === 'p')) {
    e.preventDefault();
    const b = $('#screenshotBlocker');
    b.classList.add('active');
    setTimeout(() => b.classList.remove('active'), 2000);
  }
});

// ─── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname;
  const slug = path.split('/').filter(Boolean)[1] || path.split('/').filter(Boolean)[0];
  if (slug && slug !== 'event') {
    loadEvent(slug);
  } else {
    // Buscar slug en la URL completa
    const parts = path.split('/').filter(Boolean);
    const eventSlug = parts.length >= 2 ? parts[1] : parts[0];
    if (eventSlug) loadEvent(eventSlug);
  }
  updateCartUI();
});

async function loadEvent(slug) {
  try {
    const res = await fetch(`/api/events?slug=${encodeURIComponent(slug)}`);
    const data = await res.json();
    const events = data.events || [];
    const event = events.find(e => e.slug === slug) || events[0];
    if (!event) {
      $('#eventPage').innerHTML = '<div class="empty"><i class="fas fa-calendar-xmark"></i><p>Evento no encontrado</p></div>';
      return;
    }
    currentEvent = event;
    document.title = `${event.title} | ConjoApp`;

    // Cargar fotos
    const photoRes = await fetch(`/api/photos?event_id=${event.id}`);
    const photoData = await photoRes.json();
    allPhotos = photoData.photos || [];

    renderEventPage(event, allPhotos);
  } catch (e) {
    $('#eventPage').innerHTML = `<div class="empty"><i class="fas fa-exclamation-triangle"></i><p>Error: ${e.message}</p></div>`;
  }
}

function renderEventPage(event, photos) {
  const html = `
    <section class="hero" style="margin-top:56px;padding:30px 20px;">
      <h1 style="font-size:1.4rem;">${event.title}</h1>
      <p style="color:var(--gray-metal);font-size:0.9rem;margin-top:8px;">
        ${event.date || ''} ${event.location ? '· ' + event.location : ''} · $${event.price_per_photo} USD/foto
      </p>
      ${event.discount_threshold ? `<p style="color:var(--gold);font-size:0.85rem;margin-top:8px;">
        <i class="fas fa-tag"></i> Agrega ${event.discount_threshold} fotos y obtén ${event.discount_percent}% de descuento
      </p>` : ''}
    </section>

    <div class="search-bar">
      <input type="text" class="search-input" id="searchInput" placeholder="Buscar por dorsal o nombre..." oninput="filterPhotos()">
      <button class="search-btn" onclick="filterPhotos()"><i class="fas fa-search"></i></button>
    </div>

    <div class="gallery-grid" id="galleryGrid">
      ${photos.length === 0 ? '<div class="empty"><i class="fas fa-camera"></i><p>Aún no hay fotos en este evento</p></div>' :
        photos.map(p => `
          <div class="gallery-item ${isInCart(p.id) ? 'added' : ''}" onclick="openLightbox(${p.id})" data-dorsal="${p.dorsal || ''}" data-tags="${p.tags || ''}">
            <img src="/api/photos/serve?key=${encodeURIComponent(p.thumbnail || p.r2_key_preview)}" alt="Foto ${p.id}" loading="lazy">
            <div class="watermark">© ${event.title.slice(0,20)}</div>
            <div class="gallery-item-overlay">
              <span class="gallery-item-badge">$${p.price}</span>
            </div>
            <div class="gallery-item-added"><i class="fas fa-check"></i></div>
          </div>
        `).join('')
      }
    </div>
  `;
  $('#eventPage').innerHTML = html;
  $('#cartFab').style.display = 'flex';
}

function filterPhotos() {
  const q = ($('#searchInput')?.value || '').toLowerCase().trim();
  const items = document.querySelectorAll('.gallery-item');
  items.forEach(item => {
    const dorsal = (item.dataset.dorsal || '').toLowerCase();
    const tags = (item.dataset.tags || '').toLowerCase();
    if (!q || dorsal.includes(q) || tags.includes(q)) {
      item.style.display = '';
    } else {
      item.style.display = 'none';
    }
  });
}

// ─── Lightbox ───────────────────────────────────────────────
function openLightbox(photoId) {
  const photo = allPhotos.find(p => p.id === photoId);
  if (!photo) return;
  currentLightboxPhoto = photo;
  $('#lightboxImg').src = `/api/photos/serve?key=${encodeURIComponent(photo.r2_key_preview)}`;
  $('#lightboxDorsal').textContent = photo.dorsal ? `Dorsal: ${photo.dorsal}` : '';
  $('#lightboxPrice').textContent = `$${photo.price}`;
  const addBtn = $('#lightboxAdd');
  if (isInCart(photoId)) {
    addBtn.innerHTML = '<i class="fas fa-check"></i> En el carrito';
    addBtn.classList.add('added');
  } else {
    addBtn.innerHTML = '<i class="fas fa-cart-plus"></i> Agregar al carrito';
    addBtn.classList.remove('added');
  }
  $('#lightbox').classList.add('active');
}

function closeLightbox() {
  $('#lightbox').classList.remove('active');
}

function addToCartFromLightbox() {
  if (!currentLightboxPhoto) return;
  toggleCartPhoto(currentLightboxPhoto);
  openLightbox(currentLightboxPhoto.id); // refresh button state
}

// ─── Cart ───────────────────────────────────────────────────
function isInCart(photoId) {
  return cart.some(p => p.id === photoId);
}

function toggleCartPhoto(photo) {
  const idx = cart.findIndex(p => p.id === photo.id);
  if (idx >= 0) {
    cart.splice(idx, 1);
  } else {
    cart.push({ id: photo.id, price: photo.price, preview: photo.thumbnail || photo.r2_key_preview, dorsal: photo.dorsal });
  }
  localStorage.setItem('conjoapp_cart', JSON.stringify(cart));
  updateCartUI();
  // Update gallery items
  document.querySelectorAll('.gallery-item').forEach(item => {
    const onclick = item.getAttribute('onclick');
    if (onclick && onclick.includes(photo.id)) {
      item.classList.toggle('added', isInCart(photo.id));
    }
  });
}

function updateCartUI() {
  const count = cart.length;
  const fab = $('#cartFab');
  const countEl = $('#cartCount');
  if (fab) fab.style.display = count > 0 ? 'flex' : 'none';
  if (countEl) {
    countEl.textContent = count;
    countEl.classList.toggle('visible', count > 0);
  }

  // Cart items
  const itemsEl = $('#cartItems');
  if (itemsEl) {
    if (count === 0) {
      itemsEl.innerHTML = '<p style="color:var(--gray-metal);text-align:center;padding:20px;">Carrito vacío</p>';
    } else {
      itemsEl.innerHTML = cart.map(p => `
        <div class="cart-item">
          <img src="/api/photos/serve?key=${encodeURIComponent(p.preview)}" class="cart-item-img" alt="Foto ${p.id}">
          <div class="cart-item-info">
            <div class="cart-item-id">#foto-${p.id} ${p.dorsal ? '(Dorsal ' + p.dorsal + ')' : ''}</div>
            <div class="cart-item-price">$${p.price}</div>
          </div>
          <button class="cart-item-remove" onclick="removeFromCart(${p.id})">&times;</button>
        </div>
      `).join('');
    }
  }

  // Total + discount
  const subtotal = cart.reduce((s, p) => s + p.price, 0);
  let discount = 0;
  if (currentEvent && currentEvent.discount_threshold && count >= currentEvent.discount_threshold) {
    discount = subtotal * (currentEvent.discount_percent / 100);
  }
  const total = subtotal - discount;

  const totalEl = $('#cartTotal');
  if (totalEl) totalEl.textContent = `$${total.toFixed(2)}`;

  const discountEl = $('#cartDiscount');
  if (discountEl) {
    if (discount > 0) {
      discountEl.textContent = `Descuento ${currentEvent.discount_percent}%: -$${discount.toFixed(2)}`;
      discountEl.classList.add('visible');
    } else {
      discountEl.classList.remove('visible');
    }
  }

  const buyBtn = $('#cartBuy');
  if (buyBtn) buyBtn.disabled = count === 0;
}

function removeFromCart(photoId) {
  cart = cart.filter(p => p.id !== photoId);
  localStorage.setItem('conjoapp_cart', JSON.stringify(cart));
  updateCartUI();
  if (currentLightboxPhoto && currentLightboxPhoto.id === photoId) {
    openLightbox(photoId);
  }
}

function toggleCart() {
  $('#cartPanel').classList.toggle('active');
}

// Cart FAB click
document.addEventListener('DOMContentLoaded', () => {
  const fab = $('#cartFab');
  if (fab) fab.addEventListener('click', toggleCart);
});

// ─── Checkout ───────────────────────────────────────────────
let screenshotFile = null;

function openCheckout() {
  if (cart.length === 0) return;
  const subtotal = cart.reduce((s, p) => s + p.price, 0);
  let discount = 0;
  if (currentEvent && currentEvent.discount_threshold && cart.length >= currentEvent.discount_threshold) {
    discount = subtotal * (currentEvent.discount_percent / 100);
  }
  const total = subtotal - discount;

  $('#checkoutSummary').innerHTML = `
    <div class="checkout-summary-row"><span>Fotos:</span><span>${cart.length}</span></div>
    <div class="checkout-summary-row"><span>Subtotal:</span><span>$${subtotal.toFixed(2)}</span></div>
    ${discount > 0 ? `<div class="checkout-summary-row"><span>Descuento:</span><span>-$${discount.toFixed(2)}</span></div>` : ''}
    <div class="checkout-summary-total"><span>Total a pagar:</span><span>$${total.toFixed(2)}</span></div>
  `;

  $('#checkoutModal').classList.add('active');
}

function handleScreenshot(event) {
  const file = event.target.files[0];
  if (!file) return;
  screenshotFile = file;
  const uploadEl = $('#checkoutUpload');
  uploadEl.classList.add('has-file');
  uploadEl.innerHTML = `<i class="fas fa-check-circle"></i><p>Capture adjuntado: ${file.name}</p>`;
  checkSendButton();
}

function checkSendButton() {
  const name = $('#checkoutName').value.trim();
  const phone = $('#checkoutPhone').value.trim();
  const hasScreenshot = !!screenshotFile;
  $('#checkoutSend').disabled = !(name && phone && hasScreenshot);
}

document.addEventListener('DOMContentLoaded', () => {
  $('#checkoutName')?.addEventListener('input', checkSendButton);
  $('#checkoutPhone')?.addEventListener('input', checkSendButton);
});

async function sendOrder() {
  const name = $('#checkoutName').value.trim();
  const phone = $('#checkoutPhone').value.trim();
  if (!name || !phone || !screenshotFile) return;

  const photoIds = cart.map(p => p.id);
  const subtotal = cart.reduce((s, p) => s + p.price, 0);
  let discount = 0;
  if (currentEvent && currentEvent.discount_threshold && cart.length >= currentEvent.discount_threshold) {
    discount = subtotal * (currentEvent.discount_percent / 100);
  }
  const total = subtotal - discount;

  // Subir screenshot a R2
  let screenshotKey = null;
  try {
    const formData = new FormData();
    formData.append('file', screenshotFile);
    formData.append('event_slug', currentEvent.slug);
    const uploadRes = await fetch('/api/photos', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('conjoapp_token') || '') },
      body: formData,
    });
    // Si falla upload, continuar sin screenshot (el cliente lo envía por WhatsApp directamente)
  } catch (e) { /* silent */ }

  // Crear pedido via API
  const res = await fetch('/api/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_id: currentEvent.id,
      client_name: name,
      client_phone: phone,
      photo_ids: photoIds,
      total_amount: total,
      discount_applied: discount,
      payment_screenshot: screenshotKey,
    }),
  });
  const data = await res.json();

  if (data.success && data.whatsapp_url) {
    // Abrir WhatsApp con el mensaje pre-llenado
    window.open(data.whatsapp_url, '_blank');
    // Limpiar carrito
    cart = [];
    localStorage.setItem('conjoapp_cart', '[]');
    updateCartUI();
    $('#checkoutModal').classList.remove('active');
    $('#cartPanel').classList.remove('active');
    alert('¡Pedido enviado! El fotógrafo confirmará tu pago y te enviará las fotos por WhatsApp.');
  } else {
    alert('Error: ' + (data.error || 'No se pudo procesar'));
  }
}

// Close modals on backdrop click
$('#lightbox')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeLightbox();
});
$('#checkoutModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.classList.remove('active');
});
