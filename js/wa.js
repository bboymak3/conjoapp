/* wa.js — ConjoApp: abrir WhatsApp directo en la APP (nunca en la página web en el teléfono)
 * En el teléfono se usa whatsapp://send, que abre la app. Si la app no se abre
 * (no instalada), NO se carga ninguna web: se llama a onNotOpened para avisar
 * al usuario dentro de la página.
 * En computador se abre WhatsApp Web (no hay app móvil que llamar). */
(function () {
  function openWhatsApp(waUrl, onNotOpened) {
    const url = String(waUrl || '');
    const m = url.match(/^https:\/\/wa\.me\/(\d+)\?text=(.*)$/);
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!m || !mobile) { window.open(url, '_blank', 'noopener') || (window.location.href = url); return; }
    const t = Date.now();
    window.location.href = 'whatsapp://send?phone=' + m[1] + '&text=' + m[2];
    // Si pasado un momento la página sigue visible, la app no se abrió
    setTimeout(function () {
      if (!document.hidden && Date.now() - t < 4000 && typeof onNotOpened === 'function') onNotOpened();
    }, 1500);
  }
  window.openWhatsApp = openWhatsApp;
})();
