// functions/api/profile/account.js — Cambiar usuario y/o contraseña (pide la contraseña actual)
// POST { current_password, username?, new_password? }
import {
  cors, json, error, requireAuth, ensureSchema, serverError, rateLimit,
  verifyPassword, hashPassword, cleanUsername, invalidateSessions, issueToken,
} from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);
    if (!(await rateLimit(env, request, 'account', 10, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);

    const body = await request.json().catch(() => ({}));
    const user = await env.DB.prepare('SELECT id, email, password_hash FROM FotoApp_users WHERE id = ?').bind(payload.sub).first();
    if (!user) return error('Usuario no encontrado', 404);
    if (!(await verifyPassword(String(body.current_password || ''), user.password_hash))) return error('La contraseña actual no es correcta', 403);

    const username = body.username ? cleanUsername(body.username) : user.email;
    if (!username) return error('El usuario debe tener de 3 a 60 caracteres, sin espacios (letras, números, . _ - @)');
    let hash = user.password_hash;
    if (body.new_password) {
      const np = String(body.new_password);
      if (np.length < 8 || np.length > 200) return error('La contraseña nueva debe tener al menos 8 caracteres');
      hash = await hashPassword(np);
    }
    try {
      await env.DB.prepare('UPDATE FotoApp_users SET email = ?, password_hash = ? WHERE id = ?').bind(username, hash, user.id).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e && e.message))) return error('Ese usuario ya está en uso');
      throw e;
    }
    // Cierra las demás sesiones y entrega una nueva a quien acaba de cambiarla
    await invalidateSessions(env);
    return json({ success: true, token: await issueToken(env, { id: user.id, email: username }) });
  } catch (e) {
    return serverError(e);
  }
}
