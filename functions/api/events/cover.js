// functions/api/events/cover.js — Set cover_image for an event
import { cors, json, error, requireAuth, ensureSchema } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// POST /api/events/cover  { event_id, photo_id }
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json();
    const eventId = parseInt(body.event_id, 10);
    const photoId = parseInt(body.photo_id, 10);
    if (!eventId || !photoId) return error('event_id y photo_id requeridos');

    // Obtener la foto y verificar que pertenece al evento
    const photo = await env.DB.prepare(
      'SELECT r2_key_preview FROM FotoApp_photos WHERE id = ? AND event_id = ? AND status = ?'
    ).bind(photoId, eventId, 'active').first();
    if (!photo) return error('Foto no encontrada en este evento', 404);

    // Actualizar cover_image del evento
    await env.DB.prepare('UPDATE FotoApp_events SET cover_image = ? WHERE id = ?')
      .bind(photo.r2_key_preview, eventId).run();

    return json({ success: true, cover_image: photo.r2_key_preview });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
