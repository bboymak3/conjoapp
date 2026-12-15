// functions/api/orders/approve.js — Aprobar pedido (pago verificado) y crear enlace de entrega
// Solo el fotógrafo dueño del evento. Idempotente: si ya hay enlace vigente, se reutiliza.
import { cors, json, error, requireAuth, ensureSchema, waNumber } from '../../_lib/shared.js';
import { sendMail, mailConfigured, esc } from '../../_lib/mail.js';

const DAYS = 7;

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('');
}

// POST /api/orders/approve  { order_id }
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json().catch(() => ({}));
    const orderId = parseInt(body.order_id, 10);
    if (!orderId) return error('order_id requerido');

    const order = await env.DB.prepare(
      'SELECT o.id, o.client_name, o.client_phone, o.client_email, o.photo_ids, o.status, o.delivery_token, o.delivery_expires, e.user_id, e.title AS event_title ' +
      'FROM FotoApp_orders o JOIN FotoApp_events e ON e.id = o.event_id WHERE o.id = ?'
    ).bind(orderId).first();
    if (!order) return error('Pedido no encontrado', 404);
    if (order.user_id !== payload.sub) return error('No autorizado para este pedido', 403);

    const now = Math.floor(Date.now() / 1000);
    let token = order.delivery_token;
    let expires = order.delivery_expires;
    // Si no hay enlace o ya venció, crear uno nuevo con vigencia completa
    if (!token || !expires || expires < now) {
      token = newToken();
      expires = now + DAYS * 24 * 3600;
    }
    await env.DB.prepare(
      "UPDATE FotoApp_orders SET status = 'paid', delivery_token = ?, delivery_expires = ? WHERE id = ?"
    ).bind(token, expires, orderId).run();

    const origin = new URL(request.url).origin;
    const deliveryUrl = `${origin}/entrega/?o=${orderId}&t=${token}`;
    const waText = `Hola ${order.client_name}! Tu pago fue verificado ✅\n` +
      `Aquí puedes descargar tus fotos de "${order.event_title}" (sin marca de agua):\n${deliveryUrl}\n\n` +
      `El enlace está disponible por ${DAYS} días. ¡Gracias por tu compra!`;
    const num = waNumber(order.client_phone);
    const waUrl = num ? `https://wa.me/${num}?text=${encodeURIComponent(waText)}` : null;

    // Correo al cliente (best-effort). Con Cloudflare Free solo llega a direcciones verificadas;
    // con Workers Paid llega a cualquiera. Un fallo nunca impide la entrega por WhatsApp.
    let email = 'none';
    if (order.client_email) {
      if (!mailConfigured(env)) email = 'not_configured';
      else {
        const r = await sendMail(env, {
          to: order.client_email,
          subject: `Tus fotos de ${String(order.event_title || '').replace(/[\r\n]+/g, ' ').slice(0, 80)}`,
          text: waText,
          html: `<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:480px">
<h2 style="margin:0 0 10px">¡Tu pago fue verificado! ✅</h2>
<p>Hola ${esc(order.client_name)}, aquí puedes descargar tus fotos de <b>${esc(order.event_title)}</b> sin marca de agua.</p>
<p><a href="${esc(deliveryUrl)}" style="display:inline-block;background:#00A859;color:#fff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:600">Descargar mis fotos</a></p>
<p style="color:#666;font-size:13px">El enlace está disponible por ${DAYS} días.</p></div>`,
        });
        email = r.ok ? 'sent' : 'failed';
      }
    }

    return json({ success: true, delivery_url: deliveryUrl, wa_url: waUrl, email, expires_at: expires });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
