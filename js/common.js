/* common.js — utilidades compartidas por todas las páginas (antes estaban copiadas en cada archivo) */
const $ = (s) => document.querySelector(s);

// Escapa texto antes de ponerlo en innerHTML (títulos, dorsales, nombres... nunca confiar en ellos)
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// ─── Tema claro/oscuro ──────────────────────────────────────
function getTheme() { return localStorage.getItem('conjoapp_theme') || 'dark'; }
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('conjoapp_theme', t);
  const b = $('#themeBtn');
  if (b) b.innerHTML = t === 'dark' ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
}
setTheme(getTheme());
document.addEventListener('DOMContentLoaded', () => {
  const b = $('#themeBtn');
  if (b) b.addEventListener('click', () => setTheme(getTheme() === 'dark' ? 'light' : 'dark'));
  setTheme(getTheme()); // el botón ya existe: pinta el icono correcto
});

// ─── Botón "atrás": pide confirmación antes de salir ────────
// onClosePanel(): devuelve true si cerró algo (carrito, visor...) y por tanto no hay que preguntar
function initExitConfirm(message, onClosePanel, onExit) {
  history.pushState({ app: 1 }, '', location.href);
  window.addEventListener('popstate', () => {
    if (onClosePanel && onClosePanel()) { history.pushState({ app: 1 }, '', location.href); return; }
    const modal = document.createElement('div');
    modal.id = 'exitModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
    modal.innerHTML = `<div class="ios-alert">
      <i class="fas fa-circle-question" style="font-size:2.4rem;color:var(--green);margin-bottom:14px;"></i>
      <h3 style="color:var(--text);font-size:1.1rem;margin-bottom:8px;">¿Realmente deseas salir?</h3>
      <p style="color:var(--text-muted);font-size:0.86rem;margin-bottom:20px;">${esc(message)}</p>
      <div class="ios-actions">
        <button id="exitNo" class="ios-btn ios-btn-filled"><i class="fas fa-xmark"></i> No, quedarme</button>
        <button id="exitYes" class="ios-btn ios-btn-danger"><i class="fas fa-door-open"></i> Sí, salir</button>
      </div></div>`;
    document.body.appendChild(modal);
    document.getElementById('exitNo').onclick = () => { modal.remove(); history.pushState({ app: 1 }, '', location.href); };
    document.getElementById('exitYes').onclick = () => { modal.remove(); onExit(); };
  });
}

// ─── Nombre del sitio (portafolio del dueño) ────────────────
// Se pinta enseguida con el último nombre guardado y se actualiza con el que dice el servidor (/api/site)
let BRAND = localStorage.getItem('conjoapp_brand') || '';
if (!document.documentElement.dataset.t0) document.documentElement.dataset.t0 = document.title;
function brandName() { return BRAND || 'Portafolio'; }
function paintBrand() {
  if (!BRAND) return;
  document.querySelectorAll('.nav-logo > span').forEach((e) => { e.textContent = BRAND; });
  document.querySelectorAll('.brand-name').forEach((e) => { e.textContent = BRAND; });
  document.title = document.documentElement.dataset.t0.replace(/ConjoApp/g, BRAND);
}
function setBrand(name) {
  if (!name) return;
  BRAND = String(name);
  localStorage.setItem('conjoapp_brand', BRAND);
  paintBrand();
}
let SITE = {}; // datos públicos del sitio (nombre, WhatsApp de contacto)
const brandReady = fetch('/api/site').then((r) => r.json()).then((d) => { SITE = d || {}; setBrand(SITE.name); return BRAND; }).catch(() => BRAND);
document.addEventListener('DOMContentLoaded', paintBrand);
