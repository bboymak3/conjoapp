// functions/api/auth/login.js
import { cors, json, error, ensureSchema, verifyPassword, serverError, issueToken, rateLimit } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    // Freno a la fuerza bruta: 10 intentos cada 15 minutos por IP
    if (!(await rateLimit(env, request, 'login', 10, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);
    const body = await request.json();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!email || !password) return error('Email y password son requeridos');

    const user = await env.DB.prepare(
      'SELECT id, email, name, whatsapp, password_hash FROM FotoApp_users WHERE email = ?'
    ).bind(email).first();
    if (!user) return error('Credenciales inválidas', 401);

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) return error('Credenciales inválidas', 401);

    const token = await issueToken(env, user);
    return json({ success: true, token, user: { id: user.id, email: user.email, name: user.name, whatsapp: user.whatsapp } });
  } catch (e) {
    return serverError(e);
  }
}
