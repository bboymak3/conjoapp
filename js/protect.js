/* protect.js — ConjoApp: disuasión de capturas y copia (compartido).
 * Nota: ningún sitio web puede bloquear la captura por hardware (volumen+encendido)
 * del teléfono; eso solo lo hace una app nativa. Aquí se oculta la imagen cuando el
 * navegador lo permite y la marca de agua horneada protege el resto. */
(function () {
  const $ = (s) => document.querySelector(s);
  const root = document.documentElement;

  function flashBlocker() {
    const b = $('#screenshotBlocker');
    if (b) { b.classList.add('active'); setTimeout(() => b.classList.remove('active'), 2000); }
  }
  const shield = (on) => root.classList.toggle('shield', on);

  // Menú secundario, arrastrar, seleccionar, copiar
  const allowed = (t) => t && t.closest && t.closest('input, textarea, .allow-copy');
  ['contextmenu', 'selectstart', 'copy', 'cut'].forEach(ev =>
    document.addEventListener(ev, e => { if (!allowed(e.target)) e.preventDefault(); }, true));
  document.addEventListener('dragstart', e => e.preventDefault(), true);

  // Atajos de captura / guardado / inspección / impresión
  document.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && ['a', 'c', 'x'].includes(k) && allowed(document.activeElement)) return;
    const block =
      e.key === 'PrintScreen' || e.key === 'F12' ||
      (mod && ['p', 's', 'c', 'x', 'u', 'a'].includes(k)) ||
      (mod && e.shiftKey && ['s', 'i', 'j', 'c', '3', '4', '5'].includes(k)) ||
      (e.metaKey && e.shiftKey && k === 's') ||
      (e.shiftKey && e.key === 'Meta');
    if (block) { e.preventDefault(); shield(true); flashBlocker(); setTimeout(() => shield(document.hidden), 1500); return false; }
  }, true);
  document.addEventListener('keyup', e => {
    if (e.key === 'PrintScreen') {
      try { navigator.clipboard.writeText(' '); } catch (_) { /* sin permiso */ }
      flashBlocker();
    }
  }, true);

  // Ocultar el contenido cuando la página pierde foco / se oculta / se imprime
  document.addEventListener('visibilitychange', () => shield(document.hidden));
  window.addEventListener('blur', () => shield(true));
  window.addEventListener('focus', () => shield(false));
  window.addEventListener('pagehide', () => shield(true));
  window.addEventListener('pageshow', () => shield(false));
  window.addEventListener('beforeprint', () => shield(true));
  window.addEventListener('afterprint', () => shield(false));
})();
