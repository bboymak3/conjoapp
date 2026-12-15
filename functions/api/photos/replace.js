// functions/api/photos/replace.js — Reemplaza una foto existente por su versión
// optimizada (WebP, resolución reducida) + vistas con marca de agua horneada.
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';
import { readWebp, buildKeys, newBaseName, WEBP_META } from '../../_lib/photos.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// POST /api/photos/replace  (multipart: photo_id, file, preview, thumb)
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    if (!env.PHOTOS_BUCKET) return error('Bucket R2 no configurado', 500);

    const formData = await request.formData();
    const photoId = parseInt(formData.get('photo_id'), 10);
    if (!photoId) return error('photo_id requerido');

    const photo = await env.DB.prepare(
      'SELECT p.id, p.event_id, p.r2_key_original, p.r2_key_preview, p.thumbnail, e.slug, e.user_id, e.cover_image ' +
      'FROM FotoApp_photos p JOIN FotoApp_events e ON e.id = p.event_id WHERE p.id = ?'
    ).bind(photoId).first();
    if (!photo) return error('Foto no encontrada', 404);
    if (photo.user_id !== payload.sub) return error('No autorizado para esta foto', 403);

    let original, preview, thumb;
    try {
      original = await readWebp(formData, 'file');
      preview = await readWebp(formData, 'preview');
      thumb = await readWebp(formData, 'thumb');
    } catch (e) {
      return error(e.message);
    }

    const keys = buildKeys(photo.slug, newBaseName());
    await env.PHOTOS_BUCKET.put(keys.original, original, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.preview, preview, WEBP_META);
    await env.PHOTOS_BUCKET.put(keys.thumb, thumb, WEBP_META);

    const oldKeys = [photo.r2_key_original, photo.r2_key_preview, photo.thumbnail].filter(Boolean);
    const stmts = [
      env.DB.prepare('UPDATE FotoApp_photos SET r2_key_original = ?, r2_key_preview = ?, thumbnail = ? WHERE id = ?')
        .bind(keys.original, keys.preview, keys.thumb, photoId),
    ];
    // Si esta foto era la portada del evento, apuntar a la nueva miniatura
    if (photo.cover_image && oldKeys.includes(photo.cover_image)) {
      stmts.push(env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?').bind(keys.thumb, photo.event_id));
    }
    await env.DB.batch(stmts);

    // Borrar los objetos viejos (sin marca) una vez que la BD ya apunta a los nuevos
    const toDelete = [...new Set(oldKeys)].filter(k => !Object.values(keys).includes(k));
    if (toDelete.length) await env.PHOTOS_BUCKET.delete(toDelete);

    return json({ success: true, id: photoId, preview: keys.preview });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
