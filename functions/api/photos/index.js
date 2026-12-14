// functions/api/photos/index.js — Listar fotos de un evento + subir
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';

const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'webp'];

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// GET /api/photos?event_id=X → lista de fotos
export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const url = new URL(request.url);
    const eventId = url.searchParams.get('event_id');
    if (!eventId) return error('event_id requerido');

    const rows = await env.DB.prepare(
      'SELECT id, event_id, r2_key_preview, thumbnail, dorsal, tags, price, status FROM FotoApp_photos WHERE event_id = ? AND status = ? ORDER BY id ASC'
    ).bind(parseInt(eventId, 10), 'active').all();
    return json({ photos: rows.results || [] });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}

// POST /api/photos/upload → subir foto (multipart/form-data)
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    if (!env.PHOTOS_BUCKET) return error('Bucket R2 no configurado', 500);

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file) return error('Archivo requerido');

    const eventId = formData.get('event_id');
    if (!eventId) return error('event_id requerido');

    const ext = (file.name || '').split('.').pop().toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) return error(`Formato no permitido: ${ALLOWED_EXT.join(', ')}`);

    const arrayBuffer = await file.arrayBuffer();
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const eventSlug = formData.get('event_slug') || `event-${eventId}`;
    const r2KeyOriginal = `conjoapp/${eventSlug}/original/${filename}`;
    const r2KeyPreview = `conjoapp/${eventSlug}/preview/${filename}`;
    const thumbKey = `conjoapp/${eventSlug}/thumb/${filename}`;

    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    // Subir original
    await env.PHOTOS_BUCKET.put(r2KeyOriginal, arrayBuffer, {
      httpMetadata: { contentType },
    });

    // Subir como preview (sin watermark por ahora — se procesa en cliente)
    await env.PHOTOS_BUCKET.put(r2KeyPreview, arrayBuffer, {
      httpMetadata: { contentType },
    });

    // Subir thumbnail (mismo archivo — el navegador lo escala)
    await env.PHOTOS_BUCKET.put(thumbKey, arrayBuffer, {
      httpMetadata: { contentType },
    });

    const dorsal = formData.get('dorsal') || null;
    const tags = formData.get('tags') || null;
    const price = formData.get('price') ? parseFloat(formData.get('price')) : 1.00;

    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_photos (event_id, r2_key_original, r2_key_preview, thumbnail, dorsal, tags, price) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(parseInt(eventId, 10), r2KeyOriginal, r2KeyPreview, thumbKey, dorsal, tags, price).run();

    return json({ success: true, id: result.meta.last_row_id, preview_url: `/api/photos/serve?key=${encodeURIComponent(r2KeyPreview)}` });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
