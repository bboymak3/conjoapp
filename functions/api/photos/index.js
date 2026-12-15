// functions/api/photos/index.js — Listar fotos + subir (con auto-cover)
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';
import { readWebp, buildKeys, newBaseName, WEBP_META } from '../../_lib/photos.js';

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

// POST /api/photos  (multipart)
//   file    = original optimizado WebP, sin marca (privado)
//   preview = WebP con marca de agua horneada (público)
//   thumb   = miniatura WebP con marca de agua (público)
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    if (!env.PHOTOS_BUCKET) return error('Bucket R2 no configurado', 500);

    const formData = await request.formData();
    const eventId = parseInt(formData.get('event_id'), 10);
    if (!eventId) return error('event_id requerido');

    const event = await env.DB.prepare('SELECT id, slug, user_id, cover_image FROM FotoApp_events WHERE id = ?').bind(eventId).first();
    if (!event) return error('Evento no encontrado', 404);
    if (event.user_id !== payload.sub) return error('No autorizado para este evento', 403);

    let original, preview, thumb;
    try {
      original = await readWebp(formData, 'file');
      preview = await readWebp(formData, 'preview');
      thumb = await readWebp(formData, 'thumb');
    } catch (e) {
      return error(e.message);
    }

    const keys = buildKeys(event.slug, newBaseName());
    await env.PHOTOS_BUCKET.put(keys.original, original, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.preview, preview, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.thumb, thumb, WEBP_META);

    const dorsal = formData.get('dorsal') || null;
    const tags = formData.get('tags') || null;
    const price = formData.get('price') ? parseFloat(formData.get('price')) : 1.00;

    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_photos (event_id, r2_key_original, r2_key_preview, thumbnail, dorsal, tags, price) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(eventId, keys.original, keys.preview, keys.thumb, dorsal, tags, price).run();

    const photoId = result.meta.last_row_id;

    // Portada: si el fotógrafo lo pidió o el evento aún no tiene
    const setAsCover = formData.get('set_as_cover') === '1' || formData.get('set_as_cover') === 'true';
    if (setAsCover || !event.cover_image) {
      await env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?').bind(keys.thumb, eventId).run();
    }

    return json({ success: true, id: photoId, preview_url: `/api/photos/serve?key=${encodeURIComponent(keys.preview)}` });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
