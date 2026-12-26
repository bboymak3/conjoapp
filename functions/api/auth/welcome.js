// functions/api/auth/welcome.js — Primer ingreso del dueño del sistema (enlace de un solo uso)
//
// GET  ?k=TOKEN → { valid, name, pago }   (para saludar y precargar los datos actuales)
// POST { k, username, password, name, bank, account, ci, phone, whatsapp } → deja SU usuario y contraseña y crea la sesión
//
// El enlace es /admin/bienvenida/?k=TOKEN. En el código solo está la HUELLA del token, nunca el token.
// Al usarse queda anotado en la base de datos y deja de funcionar. Para un enlace nuevo hay que cambiar WELCOME_FP.
import {
  cors, json, error, ensureSchema, serverError, safeEqual, rateLimit, hashPassword,
  issueToken, invalidateSessions, cleanUsername, cleanPago,
} from '../../_lib/shared.js';

const WELCOME_FP = '19a1916836f14af3a196a96c2677b1ca5838990b42f6fe29879058126da83790';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

async function fingerprint(token) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('conjoapp-welcome:' + token));
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ¿El token es el correcto y aún no se usó?
async function tokenOk(env, token) {
  const t = String(token || '');
  if (!/^[0-9a-f]{48}$/.test(t)) return false;
  if (!safeEqual(await fingerprint(t), WELCOME_FP)) return false;
  const used = await env.DB.prepare('SELECT 1 AS x FROM FotoApp_settings WHERE key = ?').bind('welcome_used_' + WELCOME_FP.slice(0, 16)).first();
  return !used;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!(await rateLimit(env, request, 'welcome', 20, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);
    if (!(await tokenOk(env, new URL(request.url).searchParams.get('k')))) return json({ valid: false });
    const u = await env.DB.prepare('SELECT name, whatsapp, pago_movil_bank, pago_movil_account, pago_movil_ci, pago_movil_phone FROM FotoApp_users ORDER BY id LIMIT 1').first();
    return json({
      valid: true,
      name: u ? u.name : '',
      pago: u ? { bank: u.pago_movil_bank, account: u.pago_movil_account, ci: u.pago_movil_ci, phone: u.pago_movil_phone, whatsapp: u.whatsapp } : null,
    });
  } catch (e) {
    return serverError(e);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let burned = false;
  try {
    await ensureSchema(env);
    if (!(await rateLimit(env, request, 'welcome', 20, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);
    const body = await request.json().catch(() => ({}));
    if (!(await tokenOk(env, body.k))) return error('Enlace no válido o ya usado', 403);

    const username = cleanUsername(body.username);
    const password = String(body.password || '');
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!username) return error('El usuario debe tener de 3 a 60 caracteres, sin espacios (letras, números, . _ - @)');
    if (password.length < 8 || password.length > 200) return error('La contraseña debe tener al menos 8 caracteres');
    if (!name) return error('Escribe tu nombre');
    const pago = cleanPago(body);
    if (pago.error) return error(pago.error);
    const p = pago.value;

    // Se quema el enlace primero: si llegan dos envíos a la vez, solo uno lo consigue
    const burn = await env.DB.prepare('INSERT OR IGNORE INTO FotoApp_settings (key, value) VALUES (?, ?)').bind('welcome_used_' + WELCOME_FP.slice(0, 16), String(Date.now())).run();
    if (burn.meta && burn.meta.changes === 0) return error('Enlace no válido o ya usado', 403);
    burned = true;

    const passwordHash = await hashPassword(password);
    const user = await env.DB.prepare('SELECT id FROM FotoApp_users ORDER BY id LIMIT 1').first();
    let userId;
    if (user) {
      userId = user.id;
      await env.DB.prepare(
        'UPDATE FotoApp_users SET email = ?, password_hash = ?, name = ?, whatsapp = ?, pago_movil_bank = ?, pago_movil_account = ?, pago_movil_ci = ?, pago_movil_phone = ? WHERE id = ?'
      ).bind(username, passwordHash, name, p.whatsapp, p.bank, p.account, p.ci, p.phone, userId).run();
    } else {
      const r = await env.DB.prepare(
        'INSERT INTO FotoApp_users (email, password_hash, name, whatsapp, pago_movil_bank, pago_movil_account, pago_movil_ci, pago_movil_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(username, passwordHash, name, p.whatsapp, p.bank, p.account, p.ci, p.phone).run();
      userId = r.meta.last_row_id;
    }
    await invalidateSessions(env); // las sesiones anteriores dejan de valer
    return json({ success: true, token: await issueToken(env, { id: userId, email: username }) });
  } catch (e) {
    // Si algo falló a medias, el enlace no queda gastado
    if (burned) { try { await env.DB.prepare('DELETE FROM FotoApp_settings WHERE key = ?').bind('welcome_used_' + WELCOME_FP.slice(0, 16)).run(); } catch (_) { /* nada */ } }
    return serverError(e);
  }
}
