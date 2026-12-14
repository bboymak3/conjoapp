// functions/api/photos/serve.js — Servir imagen desde R2
import { cors } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    if (!env.PHOTOS_BUCKET) return new Response('Bucket no configurado', { status: 500 });
    const key = new URL(request.url).searchParams.get('key');
    if (!key) return new Response('Key requerido', { status: 400 });

    const object = await env.PHOTOS_BUCKET.get(key);
    if (!object) return new Response('Imagen no encontrada', { status: 404 });

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('Access-Control-Allow-Origin', '*');
    return new Response(object.body, { headers });
  } catch (e) {
    return new Response('Error: ' + e.message, { status: 500 });
  }
}
