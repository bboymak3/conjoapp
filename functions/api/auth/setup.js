// functions/api/auth/setup.js — Crear usuario fotógrafo inicial
import { cors, json, error, hashPassword, ensureSchema, serverError, issueToken, cleanUsername } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const existing = await env.DB.prepare('SELECT COUNT(*) as count FROM FotoApp_users').first();
    if (existing && existing.count > 0) {
      return error('Ya existe un usuario. Usa /api/auth/login.', 403);
    }
    const body = await request.json();
    const email = cleanUsername(body.email);
    const password = body.password || '';
    const name = body.name || 'Fotógrafo';
    const whatsapp = String(body.whatsapp || '').replace(/[^0-9+ -]/g, '').slice(0, 20);

    if (!email || !password) return error('Usuario (3 a 60 caracteres, sin espacios) y contraseña son requeridos');
    if (password.length < 8) return error('La contraseña debe tener al menos 8 caracteres');

    const passwordHash = await hashPassword(password);
    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_users (email, password_hash, name, whatsapp) VALUES (?, ?, ?, ?)'
    ).bind(email, passwordHash, name, whatsapp).run();

    const userId = result.meta.last_row_id;
    const token = await issueToken(env, { id: userId, email });
    return json({ success: true, token, user: { id: userId, email, name, whatsapp } });
  } catch (e) {
    return serverError(e);
  }
}
