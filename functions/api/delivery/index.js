// functions/api/delivery/index.js — Lista de fotos de un pedido pagado (público con token)
import { cors, json, error, ensureSchema, safeEqual } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// GET /api/delivery?o=ORDER_ID&t=TOKEN
export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const url = new URL(request.url);
    const orderId = parseInt(url.searchParams.get('o'), 10);
    const token = url.searchParams.get('t') || '';
    // Mismo error para pedido inexistente, token malo, no pagado o vencido
    const bad = () => error('Enlace no válido o vencido', 403);
    if (!orderId || !token) return bad();

    const order = await env.DB.prepare(
      'SELECT o.id, o.photo_ids, o.status, o.delivery_token, o.delivery_expires, e.title AS event_title ' +
      'FROM FotoApp_orders o JOIN FotoApp_events e ON e.id = o.event_id WHERE o.id = ?'
    ).bind(orderId).first();
    const now = Math.floor(Date.now() / 1000);
    if (!order || order.status !== 'paid' || !order.delivery_token || !safeEqual(order.delivery_token, token) || !order.delivery_expires || order.delivery_expires < now) return bad();

    let ids = [];
    try { ids = JSON.parse(order.photo_ids).map(n => parseInt(n, 10)).filter(Boolean); } catch (_) { /* vacío */ }
    if (!ids.length) return json({ event: order.event_title, photos: [] });

    const marks = ids.map(() => '?').join(',');
    const rows = await env.DB.prepare(`SELECT id, thumbnail, r2_key_preview FROM FotoApp_photos WHERE id IN (${marks})`).bind(...ids).all();
    const photos = (rows.results || []).map(p => ({ id: p.id, thumb: p.thumbnail || p.r2_key_preview }));
    return json({ event: order.event_title, expires_at: order.delivery_expires, photos });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
