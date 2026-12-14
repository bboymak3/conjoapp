// functions/api/events/index.js — Listar y crear eventos
import { cors, json, error, requireAuth, ensureSchema, slugify } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug');
    
    if (slug) {
      // Buscar evento por slug
      const row = await env.DB.prepare(
        'SELECT id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image, status FROM FotoApp_events WHERE slug = ? AND status = ?'
      ).bind(slug, 'active').first();
      return json({ events: row ? [row] : [] });
    }
    
    // Listar todos
    const rows = await env.DB.prepare(
      'SELECT id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image, status FROM FotoApp_events WHERE status = ? ORDER BY date DESC'
    ).bind('active').all();
    return json({ events: rows.results || [] });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const body = await request.json();
    const title = (body.title || '').trim();
    if (!title) return error('Título requerido');

    let slug = slugify(title);
    let suffix = 0;
    while (true) {
      const ex = await env.DB.prepare('SELECT id FROM FotoApp_events WHERE slug = ?').bind(slug).first();
      if (!ex) break;
      suffix++;
      slug = slugify(title) + '-' + suffix;
    }

    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_events (user_id, title, slug, date, location, price_per_photo, discount_threshold, discount_percent, cover_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      payload.sub, title, slug,
      body.date || new Date().toISOString().slice(0, 10),
      body.location || null,
      body.price_per_photo || 1.00,
      body.discount_threshold || 4,
      body.discount_percent || 10,
      body.cover_image || null
    ).run();

    return json({ success: true, id: result.meta.last_row_id, slug });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
