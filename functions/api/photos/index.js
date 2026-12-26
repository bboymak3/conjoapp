// functions/api/photos/index.js — Listar fotos + subir (con auto-cover)
import { json, error, requireAuth, ensureSchema, serverError } from '../../_lib/shared.js';
import { readWebp, buildKeys, newBaseName, WEBP_META } from '../../_lib/photos.js';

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
    return serverError(e);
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

    const event = await env.DB.prepare('SELECT id, slug, user_id, cover_image, price_per_photo FROM FotoApp_events WHERE id = ?').bind(eventId).first();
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

    const dorsal = String(formData.get('dorsal') || '').trim().slice(0, 20) || null;
    const tags = String(formData.get('tags') || '').trim().slice(0, 200) || null;
    // Sin precio propio, la foto cuesta lo que dice el evento (antes se cobraba siempre $1)
    const priceRaw = formData.get('price') ? parseFloat(formData.get('price')) : Number(event.price_per_photo ?? 1);
    // Un precio negativo o NaN rompería el total del pedido
    if (!Number.isFinite(priceRaw) || priceRaw < 0 || priceRaw > 10000) return error('Precio inválido');
    const price = priceRaw;

    const keys = buildKeys(event.slug, newBaseName());
    await env.PHOTOS_BUCKET.put(keys.original, original, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.preview, preview, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.thumb, thumb, WEBP_META);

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
    return serverError(e);
  }
}

// DELETE /api/photos  { photo_id | photo_ids:[...], force? }
// Borra fotos (D1 + los 3 archivos de R2). Solo el dueño del evento. Si alguna foto está en un pedido y no viene force, 409.
export async function onRequestDelete(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json().catch(() => ({}));
    const raw = Array.isArray(body.photo_ids) ? body.photo_ids : [body.photo_id];
    const ids = [...new Set(raw.map(n => parseInt(n, 10)))];
    if (!ids.length || ids.length > 200 || ids.some(n => !Number.isInteger(n) || n <= 0)) return error('photo_ids invalidos');

    const marks = ids.map(() => '?').join(',');
    const photos = (await env.DB.prepare(
      `SELECT p.id, p.event_id, p.r2_key_original, p.r2_key_preview, p.thumbnail, e.user_id, e.cover_image ` +
      `FROM FotoApp_photos p JOIN FotoApp_events e ON e.id = p.event_id WHERE p.id IN (${marks})`
    ).bind(...ids).all()).results || [];
    if (!photos.length) return error('Fotos no encontradas', 404);
    if (photos.some(p => p.user_id !== payload.sub)) return error('No autorizado', 403);

    // Pedidos que incluyen alguna de estas fotos
    const eventIds = [...new Set(photos.map(p => p.event_id))];
    const idSet = new Set(photos.map(p => p.id));
    let affected = 0;
    for (const evId of eventIds) {
      const os = (await env.DB.prepare('SELECT photo_ids FROM FotoApp_orders WHERE event_id = ?').bind(evId).all()).results || [];
      for (const o of os) {
        let arr = [];
        try { arr = JSON.parse(o.photo_ids) || []; } catch (e) {}
        if (arr.some(n => idSet.has(parseInt(n, 10)))) affected++;
      }
    }
    if (affected && body.force !== true) {
      return json({ error: 'Hay pedidos con estas fotos', needs_confirm: true, orders: affected }, 409);
    }

    const keys = new Set();
    for (const p of photos) for (const k of [p.r2_key_original, p.r2_key_preview, p.thumbnail]) if (k && String(k).startsWith('conjoapp/')) keys.add(k);
    const all = [...keys];
    for (let i = 0; i < all.length; i += 500) await env.PHOTOS_BUCKET.delete(all.slice(i, i + 500));

    const found = photos.map(p => p.id);
    await env.DB.prepare(`DELETE FROM FotoApp_photos WHERE id IN (${found.map(() => '?').join(',')})`).bind(...found).run();

    // Si se borró la portada, usar la primera foto que quede (o dejar sin portada)
    for (const evId of eventIds) {
      const ev = photos.find(p => p.event_id === evId);
      const removedKeys = photos.filter(p => p.event_id === evId).flatMap(p => [p.r2_key_preview, p.thumbnail]);
      if (ev.cover_image && removedKeys.includes(ev.cover_image)) {
        const next = await env.DB.prepare("SELECT r2_key_preview FROM FotoApp_photos WHERE event_id = ? AND status = 'active' ORDER BY id ASC LIMIT 1").bind(evId).first();
        await env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?').bind(next ? next.r2_key_preview : null, evId).run();
      }
    }

    return json({ success: true, deleted: found.length, orders: affected });
  } catch (e) {
    return serverError(e);
  }
}
