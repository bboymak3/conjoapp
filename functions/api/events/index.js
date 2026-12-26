// functions/api/events/index.js — Listar y crear eventos
import { json, error, requireAuth, ensureSchema, slugify, serverError } from '../../_lib/shared.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug');
    
    if (slug) {
      // Buscar evento por slug
      const row = await env.DB.prepare(
        'SELECT id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image, status, (SELECT COUNT(*) FROM FotoApp_photos p WHERE p.event_id = FotoApp_events.id AND p.status = \'active\') AS photo_count FROM FotoApp_events WHERE slug = ? AND status = ?'
      ).bind(slug, 'active').first();
      return json({ events: row ? [row] : [] });
    }
    
    // Listar todos
    const rows = await env.DB.prepare(
      'SELECT id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image, status, (SELECT COUNT(*) FROM FotoApp_photos p WHERE p.event_id = FotoApp_events.id AND p.status = \'active\') AS photo_count FROM FotoApp_events WHERE status = ? ORDER BY date DESC'
    ).bind('active').all();
    return json({ events: rows.results || [] });
  } catch (e) {
    return serverError(e);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json();
    const title = String(body.title || '').trim();
    if (!title) return error('Título requerido');
    if (title.length > 120) return error('Título demasiado largo');
    const location = String(body.location || '').trim().slice(0, 120) || null;
    const num = (v, def, min, max) => { const n = v === undefined || v === null || v === '' ? def : Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
    const price = num(body.price_per_photo, 1, 0, 10000);
    const threshold = num(body.discount_threshold, 4, 0, 1000);
    const percent = num(body.discount_percent, 10, 0, 100);
    if (price === null || threshold === null || percent === null) return error('Precio o descuento inválido');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : new Date().toISOString().slice(0, 10);

    const baseSlug = slugify(title) || 'evento';
    let slug = baseSlug;
    let suffix = 0;
    while (true) {
      const ex = await env.DB.prepare('SELECT id FROM FotoApp_events WHERE slug = ?').bind(slug).first();
      if (!ex) break;
      suffix++;
      slug = baseSlug + '-' + suffix;
    }

    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_events (user_id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      payload.sub, title, slug, date, location, price, Math.floor(threshold), percent,
      null
    ).run();

    return json({ success: true, id: result.meta.last_row_id, slug });
  } catch (e) {
    return serverError(e);
  }
}

// DELETE /api/events  { event_id, force? }
// Borra el evento completo: fotos (D1 + R2: original, vista previa, miniatura) y, con force, también sus pedidos y comprobantes.
// Solo el fotógrafo dueño. Si hay pedidos y no viene force, responde 409 con la cantidad para que el panel pida confirmación.
export async function onRequestDelete(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json().catch(() => ({}));
    const eventId = parseInt(body.event_id, 10);
    if (!eventId) return error('event_id requerido');

    const ev = await env.DB.prepare('SELECT id, user_id FROM FotoApp_events WHERE id = ?').bind(eventId).first();
    if (!ev) return error('Evento no encontrado', 404);
    if (ev.user_id !== payload.sub) return error('No autorizado para este evento', 403);

    const orders = (await env.DB.prepare('SELECT id, payment_screenshot FROM FotoApp_orders WHERE event_id = ?').bind(eventId).all()).results || [];
    if (orders.length && body.force !== true) {
      return json({ error: 'El evento tiene pedidos', needs_confirm: true, orders: orders.length }, 409);
    }

    const photos = (await env.DB.prepare('SELECT r2_key_original, r2_key_preview, thumbnail FROM FotoApp_photos WHERE event_id = ?').bind(eventId).all()).results || [];
    const keys = new Set();
    for (const p of photos) for (const k of [p.r2_key_original, p.r2_key_preview, p.thumbnail]) if (k && String(k).startsWith('conjoapp/')) keys.add(k);
    for (const o of orders) if (o.payment_screenshot && String(o.payment_screenshot).startsWith('conjoapp/')) keys.add(o.payment_screenshot);

    // Primero R2 (si falla, no se pierde el registro y se puede reintentar); luego la base de datos
    const all = [...keys];
    for (let i = 0; i < all.length; i += 500) await env.PHOTOS_BUCKET.delete(all.slice(i, i + 500));

    await env.DB.prepare('DELETE FROM FotoApp_orders WHERE event_id = ?').bind(eventId).run();
    await env.DB.prepare('DELETE FROM FotoApp_photos WHERE event_id = ?').bind(eventId).run();
    await env.DB.prepare('DELETE FROM FotoApp_events WHERE id = ?').bind(eventId).run();

    return json({ success: true, photos: photos.length, orders: orders.length, files: all.length });
  } catch (e) {
    return serverError(e);
  }
}
