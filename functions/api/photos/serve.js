// functions/api/photos/serve.js — Servir imagen desde R2
// Público: solo /preview/ y /thumb/ (con marca de agua horneada).
// Originales limpios y comprobantes de pago requieren sesión del fotógrafo.
import { cors, requireAuth } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    if (!env.PHOTOS_BUCKET) return new Response('Bucket no configurado', { status: 500 });
    const key = new URL(request.url).searchParams.get('key');
    if (!key || !key.startsWith('conjoapp/') || key.includes('..')) {
      return new Response('Key inválido', { status: 400 });
    }

    // Público: solo vistas con marca de agua. Todo lo demás (originales, comprobantes) es privado.
    // conjoapp/{slug}/{tipo}/{archivo}: el tipo es siempre el 3er segmento
    const kind = key.split('/')[2];
    const isPublic = kind === 'preview' || kind === 'thumb';
    const isOriginal = !isPublic;
    if (isOriginal) {
      const payload = await requireAuth(request, env);
      if (!payload) return new Response('No autorizado', { status: 401 });
    }

    const object = await env.PHOTOS_BUCKET.get(key);
    if (!object) return new Response('Imagen no encontrada', { status: 404 });

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Cache-Control', isOriginal ? 'private, no-store' : 'public, max-age=31536000, immutable');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Content-Disposition', 'inline');
    return new Response(object.body, { headers });
  } catch (e) {
    return new Response('Error: ' + e.message, { status: 500 });
  }
}
