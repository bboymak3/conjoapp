// functions/api/orders/index.js — Pedidos del fotógrafo (con comprobante)
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// GET /api/orders  (auth)
export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    const rows = await env.DB.prepare(
      'SELECT o.id, o.client_name, o.client_phone, o.photo_ids, o.total_amount, o.discount_applied, o.status, o.payment_screenshot, o.created_at, e.title AS event_title ' +
      'FROM FotoApp_orders o JOIN FotoApp_events e ON e.id = o.event_id WHERE e.user_id = ? ORDER BY o.id DESC LIMIT 100'
    ).bind(payload.sub).all();
    return json({ orders: rows.results || [] });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
