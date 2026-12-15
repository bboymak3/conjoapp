// functions/api/delivery/file.js — Descargar el ORIGINAL limpio de una foto de un pedido pagado
import { cors, ensureSchema, safeEqual, serverError } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

const deny = () => new Response('Enlace no válido o vencido', { status: 403, headers: { 'Cache-Control': 'no-store' } });

// GET /api/delivery/file?o=ORDER_ID&t=TOKEN&p=PHOTO_ID
export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!env.PHOTOS_BUCKET) return new Response('Bucket no configurado', { status: 500 });
    const url = new URL(request.url);
    const orderId = parseInt(url.searchParams.get('o'), 10);
    const token = url.searchParams.get('t') || '';
    const photoId = parseInt(url.searchParams.get('p'), 10);
    if (!orderId || !token || !photoId) return deny();

    const order = await env.DB.prepare(
      'SELECT id, photo_ids, status, delivery_token, delivery_expires FROM FotoApp_orders WHERE id = ?'
    ).bind(orderId).first();
    const now = Math.floor(Date.now() / 1000);
    if (!order || order.status !== 'paid' || !order.delivery_token || !safeEqual(order.delivery_token, token) || !order.delivery_expires || order.delivery_expires < now) return deny();

    // La foto debe pertenecer a ESTE pedido
    let ids = [];
    try { ids = JSON.parse(order.photo_ids).map(n => parseInt(n, 10)); } catch (_) { /* vacío */ }
    if (!ids.includes(photoId)) return deny();

    const photo = await env.DB.prepare('SELECT r2_key_original FROM FotoApp_photos WHERE id = ?').bind(photoId).first();
    if (!photo || !photo.r2_key_original) return new Response('Foto no encontrada', { status: 404 });

    const object = await env.PHOTOS_BUCKET.get(photo.r2_key_original);
    if (!object) return new Response('Foto no encontrada', { status: 404 });

    const ext = (photo.r2_key_original.split('.').pop() || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '');
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Content-Disposition', `attachment; filename="foto-${photoId}.${ext}"`);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(object.body, { headers });
  } catch (e) {
    return new Response('Error interno', { status: 500 });
  }
}
