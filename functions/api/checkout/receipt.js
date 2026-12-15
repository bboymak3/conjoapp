// functions/api/checkout/receipt.js — Adjuntar comprobante de pago a un pedido (público, con token)
import { cors, json, error, ensureSchema } from '../../_lib/shared.js';
import { sniffImage, MAX_FILE_BYTES } from '../../_lib/photos.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

const TYPES = { jpeg: ['jpg', 'image/jpeg'], png: ['png', 'image/png'], webp: ['webp', 'image/webp'] };

// POST /api/checkout/receipt  (multipart: order_id, token, file)
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!env.PHOTOS_BUCKET) return error('Bucket R2 no configurado', 500);

    const fd = await request.formData();
    const orderId = parseInt(fd.get('order_id'), 10);
    const token = String(fd.get('token') || '');
    const file = fd.get('file');
    if (!orderId || !token) return error('order_id y token requeridos');
    if (!file || typeof file === 'string') return error('Comprobante requerido');
    if (file.size > MAX_FILE_BYTES) return error('El comprobante excede 8MB');

    const order = await env.DB.prepare(
      'SELECT o.id, o.receipt_token, o.payment_screenshot, e.slug FROM FotoApp_orders o JOIN FotoApp_events e ON e.id = o.event_id WHERE o.id = ?'
    ).bind(orderId).first();
    // Mismo mensaje para "no existe" y "token malo": no revelar qué pedidos existen
    if (!order || !order.receipt_token || order.receipt_token !== token) return error('Pedido no válido', 403);
    if (order.payment_screenshot) return error('Este pedido ya tiene comprobante', 409);

    const buf = await file.arrayBuffer();
    const kind = sniffImage(new Uint8Array(buf));
    if (!kind) return error('El comprobante debe ser una imagen JPG, PNG o WebP');
    const [ext, mime] = TYPES[kind];

    const key = `conjoapp/${order.slug}/payments/order-${orderId}-${Date.now()}.${ext}`;
    await env.PHOTOS_BUCKET.put(key, buf, { httpMetadata: { contentType: mime } });
    await env.DB.prepare('UPDATE FotoApp_orders SET payment_screenshot = ? WHERE id = ?').bind(key, orderId).run();

    return json({ success: true });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
