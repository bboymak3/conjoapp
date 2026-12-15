/* wa.js — ConjoApp: abrir WhatsApp directo en la APP (no en la página web de WhatsApp)
 * Con enlaces https://wa.me/... el navegador del teléfono a veces muestra la página
 * "Abrir aplicación". El esquema whatsapp://send abre la app directamente.
 * Si la app no está instalada, tras 1.5 s se cae al enlace wa.me normal. */
(function () {
  function openWhatsApp(waUrl) {
    const url = String(waUrl || '');
    const m = url.match(/^https:\/\/wa\.me\/(\d+)\?text=(.*)$/);
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!m || !mobile) { window.open(url, '_blank', 'noopener') || (window.location.href = url); return; }
    const t = Date.now();
    window.location.href = 'whatsapp://send?phone=' + m[1] + '&text=' + m[2];
    // Si la app no se abrió (la página sigue visible), usar el enlace web
    setTimeout(function () {
      if (!document.hidden && Date.now() - t < 4000) window.location.href = url;
    }, 1500);
  }
  window.openWhatsApp = openWhatsApp;
})();
