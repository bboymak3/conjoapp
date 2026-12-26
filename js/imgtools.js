/* imgtools.js — ConjoApp: reducir resolución + WebP + marca de agua horneada (admin) */
(function () {
  const MAX_ORIGINAL = 1600; // versión de entrega (sin marca, privada)
  const MAX_PREVIEW = 1200;  // vista pública (con marca)
  const MAX_THUMB = 480;     // miniatura pública (con marca)
  let WM_TEXT = '© ConjoApp'; // se cambia con ImgTools.setWatermarkText (el panel pone el nombre del dueño)

  function loadImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('La imagen está dañada o no se puede leer')); };
      img.src = url;
    });
  }

  function scaledCanvas(img, maxDim) {
    let w = img.naturalWidth, h = img.naturalHeight;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return c;
  }

  // Texto BLANCO 100% opaco (alpha 1) con borde negro de 2 px para que se lea
  // sobre fondos claros. Patrón diagonal escalonado y denso sobre toda la foto.
  function applyWatermark(canvas, text = WM_TEXT) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');
    const fs = Math.max(13, Math.round(Math.min(w, h) / 15));
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.font = `800 ${fs}px -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // Borde negro puro: el trazo se centra en el contorno y la letra blanca lo tapa por dentro,
    // así que se dibuja al doble de grosor para que queden 2 px (o más en fotos grandes) visibles por fuera
    const border = Math.max(2, fs * 0.045);
    ctx.lineWidth = border * 2;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = border;
    const tw = ctx.measureText(text).width;
    const stepX = tw * 1.3, stepY = fs * 2.6;
    const R = Math.hypot(w, h) / 2;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    let row = 0;
    for (let y = -R; y <= R; y += stepY, row++) {
      const off = (row % 2) * stepX / 2;
      for (let x = -R - stepX + off; x <= R + stepX; x += stepX) {
        ctx.strokeText(text, x, y);
        ctx.shadowColor = 'transparent';
        ctx.fillText(text, x, y);
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
      }
    }
    ctx.restore();
  }

  function toWebp(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(b => {
        // Safari/iOS no codifica WebP: devuelve PNG en silencio. Lo validamos.
        if (!b || b.type !== 'image/webp') reject(new Error('Este navegador no puede generar WebP (usa Chrome o Firefox)'));
        else resolve(b);
      }, 'image/webp', quality);
    });
  }

  // Valida + procesa. Devuelve tres Blobs WebP.
  async function processImage(file) {
    if (!file || !file.size) throw new Error('Archivo vacío');
    const img = await loadImage(file);
    if (img.naturalWidth < 50 || img.naturalHeight < 50) throw new Error('Imagen demasiado pequeña');

    const original = await toWebp(scaledCanvas(img, MAX_ORIGINAL), 0.82);

    const pc = scaledCanvas(img, MAX_PREVIEW);
    applyWatermark(pc);
    const preview = await toWebp(pc, 0.78);

    const tc = scaledCanvas(img, MAX_THUMB);
    applyWatermark(tc);
    const thumb = await toWebp(tc, 0.72);

    return { original, preview, thumb, width: img.naturalWidth, height: img.naturalHeight };
  }

  // Una foto ya tiene marca horneada si su preview termina en "-wm.webp"
  function hasBakedWatermark(key) { return /-wm\.webp$/.test(key || ''); }

  window.ImgTools = { setWatermarkText: (t) => { if (t) WM_TEXT = String(t).slice(0, 40); }, processImage, applyWatermark, hasBakedWatermark, MAX_ORIGINAL, MAX_PREVIEW, MAX_THUMB };
})();
