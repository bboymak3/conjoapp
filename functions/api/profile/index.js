// functions/api/profile/index.js — Datos del fotógrafo: nombre, WhatsApp y pago móvil (solo con sesión)
//   GET  → datos actuales
//   POST → guardar { name, bank, account, ci, phone, whatsapp }
import { cors, json, error, requireAuth, ensureSchema, serverError, cleanPago } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    const u = await env.DB.prepare(
      'SELECT email, name, whatsapp, pago_movil_bank, pago_movil_account, pago_movil_ci, pago_movil_phone FROM FotoApp_users WHERE id = ?'
    ).bind(payload.sub).first();
    if (!u) return error('Usuario no encontrado', 404);
    return json({
      username: u.email, name: u.name,
      pago: { bank: u.pago_movil_bank, account: u.pago_movil_account, ci: u.pago_movil_ci, phone: u.pago_movil_phone, whatsapp: u.whatsapp },
    });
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
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return error('Escribe tu nombre');
    const pago = cleanPago(body);
    if (pago.error) return error(pago.error);
    const p = pago.value;
    await env.DB.prepare(
      'UPDATE FotoApp_users SET name = ?, whatsapp = ?, pago_movil_bank = ?, pago_movil_account = ?, pago_movil_ci = ?, pago_movil_phone = ? WHERE id = ?'
    ).bind(name, p.whatsapp, p.bank, p.account, p.ci, p.phone, payload.sub).run();
    return json({ success: true });
  } catch (e) {
    return serverError(e);
  }
}
