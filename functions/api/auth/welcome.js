// functions/api/auth/welcome.js — Primer ingreso / recuperar acceso con un enlace de un solo uso
//
// El enlace es /admin/bienvenida/?k=CLAVE donde CLAVE es el secreto SETUP_KEY de Pages (mín. 16 caracteres).
// Cada clave sirve UNA vez: al usarla se guarda su huella en la BD y deja de funcionar.
// Para generar otro enlace en el futuro basta cambiar el valor de SETUP_KEY en Pages.
//
// GET  ?k=...  → { valid, name }
// POST { k, username, password, name, bank, account, ci, phone, whatsapp } → crea sesión
import {
  cors, json, error, ensureSchema, serverError, safeEqual, rateLimit, hashPassword,
  issueToken, invalidateSessions, cleanUsername, cleanPago,
} from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

async function fingerprint(key) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('conjoapp-setup:' + key));
  return Array.from(new Uint8Array(d)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ¿La clave es la configurada y aún no se usó?
async function keyState(env, key) {
  const real = String(env.SETUP_KEY || '');
  if (real.length < 16) return 'not_configured';
  if (!safeEqual(String(key || ''), real)) return 'invalid';
  const used = await env.DB.prepare('SELECT 1 AS x FROM FotoApp_settings WHERE key = ?').bind('setup_used_' + await fingerprint(real)).first();
  return used ? 'used' : 'ok';
}

const BAD = 'Enlace no válido o ya usado';

export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!(await rateLimit(env, request, 'welcome', 20, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);
    const k = new URL(request.url).searchParams.get('k');
    if ((await keyState(env, k)) !== 'ok') return json({ valid: false });
    const user = await env.DB.prepare('SELECT name, whatsapp, pago_movil_bank, pago_movil_account, pago_movil_ci, pago_movil_phone FROM FotoApp_users ORDER BY id LIMIT 1').first();
    return json({
      valid: true,
      name: user ? user.name : '',
      // Se muestran los datos de pago actuales para que puedan corregirse
      pago: user ? { bank: user.pago_movil_bank, account: user.pago_movil_account, ci: user.pago_movil_ci, phone: user.pago_movil_phone, whatsapp: user.whatsapp } : null,
    });
  } catch (e) {
    return serverError(e);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    if (!(await rateLimit(env, request, 'welcome', 20, 900))) return error('Demasiados intentos. Espera unos minutos.', 429);
    const body = await request.json().catch(() => ({}));
    if ((await keyState(env, body.k)) !== 'ok') return error(BAD, 403);

    const username = cleanUsername(body.username);
    const password = String(body.password || '');
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!username) return error('El usuario debe tener de 3 a 60 caracteres, sin espacios (letras, números, . _ - @)');
    if (password.length < 8 || password.length > 200) return error('La contraseña debe tener al menos 8 caracteres');
    if (!name) return error('Escribe tu nombre');
    const pago = cleanPago(body);
    if (pago.error) return error(pago.error);
    const p = pago.value;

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

    // Quemar la clave (un solo uso) y cerrar las sesiones anteriores; después crear la nueva
    await env.DB.prepare('INSERT OR IGNORE INTO FotoApp_settings (key, value) VALUES (?, ?)').bind('setup_used_' + await fingerprint(env.SETUP_KEY), String(Date.now())).run();
    await invalidateSessions(env);
    const token = await issueToken(env, { id: userId, email: username });
    return json({ success: true, token });
  } catch (e) {
    // Usuario repetido (columna UNIQUE) u otro fallo
    if (/UNIQUE/i.test(String(e && e.message))) return error('Ese usuario ya está en uso');
    return serverError(e);
  }
}
