// functions/api/auth/setup.js — Crear usuario fotógrafo inicial
import { cors, json, error, hashPassword, createJWT, ensureSchema } from '../../_lib/shared.js';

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
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const name = body.name || 'Fotógrafo';
    const whatsapp = body.whatsapp || '04128778803';

    if (!email || !password) return error('Email y password son requeridos');
    if (password.length < 8) return error('La contraseña debe tener al menos 8 caracteres');

    const passwordHash = await hashPassword(password);
    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_users (email, password_hash, name, whatsapp) VALUES (?, ?, ?, ?)'
    ).bind(email, passwordHash, name, whatsapp).run();

    const userId = result.meta.last_row_id;
    const secret = env.JWT_SECRET || 'conjoapp_default_secret_2026';
    const token = await createJWT({
      sub: userId, email, role: 'admin',
      exp: Math.floor(Date.now() / 1000) + (60 * 60 * 24 * 7),
    }, secret);

    return json({ success: true, token, user: { id: userId, email, name, whatsapp } });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
