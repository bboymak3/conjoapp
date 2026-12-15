// functions/api/checkout/receipt.js — Adjuntar comprobante de pago a un pedido (público, con token)
import { cors, json, error, ensureSchema, serverError, safeEqual, rateLimit } from '../../_lib/shared.js';
import { sniffImage, MAX_FILE_BYTES } from '../../_lib/photos.js';
import { sendMail, mailConfigured, esc, toBase64 } from '../../_lib/mail.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

async function notifyPhotographer(env, request, order, buf, ext, mime) {
  try {
    if (!env.NOTIFY_EMAIL || !mailConfigured(env)) return;
    let n = 0;
    try { n = JSON.parse(order.photo_ids).length; } catch (_) { /* sin lista */ }
    const total = Number(order.total_amount || 0).toFixed(2);
    const panel = `${new URL(request.url).origin}/admin/dashboard?pedido=${order.id}`;
    const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 60);
    const html = `<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:480px">
<h2 style="margin:0 0 12px">Nuevo pedido #${order.id}</h2>
<p><b>Cliente:</b> ${esc(order.client_name)}<br><b>WhatsApp:</b> ${esc(order.client_phone)}<br>
<b>Evento:</b> ${esc(order.event_title)}<br><b>Fotos:</b> ${n}<br><b>Total:</b> $${total} USD</p>
<p>El comprobante de pago va adjunto a este correo.</p>
<p><a href="${esc(panel)}" style="display:inline-block;background:#00A859;color:#fff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:600">Abrir en el panel</a></p></div>`;
    const text = `Nuevo pedido #${order.id}\nCliente: ${order.client_name}\nWhatsApp: ${order.client_phone}\nEvento: ${order.event_title}\nFotos: ${n}\nTotal: $${total} USD\nPanel: ${panel}\nEl comprobante va adjunto.`;
    await sendMail(env, {
      to: env.NOTIFY_EMAIL,
      subject: `Nuevo pedido #${order.id} – ${oneLine(order.client_name)} – $${total}`,
      html, text,
      attachments: [{ content: toBase64(buf), filename: `comprobante-pedido-${order.id}.${ext}`, type: mime, disposition: 'attachment' }],
    });
  } catch (e) {
    console.error('notifyPhotographer', e && e.message);
  }
}

const TYPES = { jpeg: ['jpg', 'image/jpeg'], png: ['png', 'image/png'], webp: ['webp', 'image/webp'] };

// POST /api/checkout/receipt  (multipart: order_id, token, file)
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!env.PHOTOS_BUCKET) return error('Bucket R2 no configurado', 500);
    if (!(await rateLimit(env, request, 'receipt', 30, 3600))) return error('Demasiados intentos. Intenta más tarde.', 429);
    // No leer cuerpos enormes: se corta antes de procesarlos
    if (Number(request.headers.get('content-length') || 0) > MAX_FILE_BYTES + 65536) return error('El comprobante excede 8MB', 413);

    const fd = await request.formData();
    const orderId = parseInt(fd.get('order_id'), 10);
    const token = String(fd.get('token') || '');
    const file = fd.get('file');
    if (!orderId || !token) return error('order_id y token requeridos');
    if (!file || typeof file === 'string') return error('Comprobante requerido');
    if (file.size > MAX_FILE_BYTES) return error('El comprobante excede 8MB');

    const order = await env.DB.prepare(
      'SELECT o.id, o.receipt_token, o.payment_screenshot, o.client_name, o.client_phone, o.total_amount, o.photo_ids, e.slug, e.title AS event_title ' +
      'FROM FotoApp_orders o JOIN FotoApp_events e ON e.id = o.event_id WHERE o.id = ?'
    ).bind(orderId).first();
    // Mismo mensaje para "no existe" y "token malo": no revelar qué pedidos existen
    if (!order || !order.receipt_token || !safeEqual(order.receipt_token, token)) return error('Pedido no válido', 403);
    if (order.payment_screenshot) return error('Este pedido ya tiene comprobante', 409);

    const buf = await file.arrayBuffer();
    const kind = sniffImage(new Uint8Array(buf));
    if (!kind) return error('El comprobante debe ser una imagen JPG, PNG o WebP');
    const [ext, mime] = TYPES[kind];

    const key = `conjoapp/${order.slug}/payments/order-${orderId}-${Date.now()}.${ext}`;
    await env.PHOTOS_BUCKET.put(key, buf, { httpMetadata: { contentType: mime } });
    // Atómico: si dos envíos llegan a la vez, solo el primero queda guardado
    const upd = await env.DB.prepare('UPDATE FotoApp_orders SET payment_screenshot = ? WHERE id = ? AND payment_screenshot IS NULL').bind(key, orderId).run();
    if (upd.meta && upd.meta.changes === 0) {
      await env.PHOTOS_BUCKET.delete(key);
      return error('Este pedido ya tiene comprobante', 409);
    }

    // Aviso por correo al fotógrafo con la captura adjunta (en segundo plano; nunca rompe el flujo)
    const notify = notifyPhotographer(env, request, order, buf, ext, mime);
    if (typeof context.waitUntil === 'function') context.waitUntil(notify);
    else await notify;

    return json({ success: true });
  } catch (e) {
    return serverError(e);
  }
}
