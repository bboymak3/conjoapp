// functions/api/photos/index.js — Listar fotos + subir (con auto-cover)
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';

const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'webp'];

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// GET /api/photos?event_id=X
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

    // Auto-set cover si el evento no tiene cover_image
    const photos = rows.results || [];
    if (photos.length > 0) {
      const event = await env.DB.prepare('SELECT cover_image FROM FotoApp_events WHERE id = ?').bind(parseInt(eventId, 10)).first();
      if (event && !event.cover_image) {
        await env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?')
          .bind(photos[0].r2_key_preview, parseInt(eventId, 10)).run();
      }
    }

    return json({ photos });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}

// POST /api/photos/upload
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
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    // Subir original y preview (mismo archivo)
    await env.PHOTOS_BUCKET.put(r2KeyOriginal, arrayBuffer, { httpMetadata: { contentType } });
    await env.PHOTOS_BUCKET.put(r2KeyPreview, arrayBuffer, { httpMetadata: { contentType } });

    const dorsal = formData.get('dorsal') || null;
    const tags = formData.get('tags') || null;
    const price = formData.get('price') ? parseFloat(formData.get('price')) : 1.00;

    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_photos (event_id, r2_key_original, r2_key_preview, thumbnail, dorsal, tags, price) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(parseInt(eventId, 10), r2KeyOriginal, r2KeyPreview, r2KeyPreview, dorsal, tags, price).run();

    const photoId = result.meta.last_row_id;

    // Cover logic: si el fotógrafo marcó set_as_cover, o es la primera foto, o el evento no tiene cover
    const setAsCover = formData.get('set_as_cover') === '1' || formData.get('set_as_cover') === 'true';
    const event = await env.DB.prepare('SELECT cover_image FROM FotoApp_events WHERE id = ?').bind(parseInt(eventId, 10)).first();
    const count = await env.DB.prepare('SELECT COUNT(*) as c FROM FotoApp_photos WHERE event_id = ?').bind(parseInt(eventId, 10)).first();
    if (setAsCover || count?.c === 1 || !event?.cover_image) {
      await env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?')
        .bind(r2KeyPreview, parseInt(eventId, 10)).run();
    }

    return json({ success: true, id: photoId, preview_url: `/api/photos/serve?key=${encodeURIComponent(r2KeyPreview)}` });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
