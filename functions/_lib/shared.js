// functions/_lib/shared.js — ConjoApp utilidades compartidas
// Sitio y API son del mismo origen: no hay CORS (ninguna otra web puede llamar a la API desde el navegador)
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function error(message, status = 400) {
  return json({ error: message }, status);
}

// Errores inesperados: el detalle va al log de Cloudflare, no al navegador (puede revelar SQL o rutas)
export function serverError(e) {
  console.error('server error', e && e.message);
  return json({ error: 'Error interno. Intenta de nuevo.' }, 500);
}

// ─── Utilidades de bytes ───────────────────────────────────
export const toHex = (bytes) => Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
// Token aleatorio (n bytes → 2n caracteres hex)
export const randomHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));

// ─── PBKDF2 password hashing ───────────────────────────────
const enc = () => new TextEncoder();

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
  const hashBuf = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const saltHex = toHex(salt);
  const hashHex = toHex(new Uint8Array(hashBuf));
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

export async function verifyPassword(password, storedHash) {
  if (!String(storedHash || '').startsWith('pbkdf2$')) return false;
  const [, iterations, saltHex, expectedHash] = storedHash.split('$');
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map(b => parseInt(b, 16)));
  const key = await crypto.subtle.importKey('raw', enc().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
  const hashBuf = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: parseInt(iterations, 10), hash: 'SHA-256' }, key, 256);
  const computedHash = toHex(new Uint8Array(hashBuf));
  return safeEqual(computedHash, expectedHash);
}

// ─── JWT ────────────────────────────────────────────────────
function base64url(data) {
  const str = typeof data === 'string' ? data : JSON.stringify(data);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(str) {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  if (pad) base64 += '='.repeat(4 - pad);
  return JSON.parse(atob(base64));
}

export async function createJWT(payload, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerB64 = base64url(header);
  const payloadB64 = base64url(payload);
  const data = `${headerB64}.${payloadB64}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  const signatureB64 = base64url(String.fromCharCode(...new Uint8Array(signature)));
  return `${data}.${signatureB64}`;
}

export async function verifyJWT(token, secret) {
  try {
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = base64urlDecode(headerB64);
    if (!header || header.alg !== 'HS256') return null;
    const data = `${headerB64}.${payloadB64}`;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    let sigBase64 = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
    const sigPad = sigBase64.length % 4;
    if (sigPad) sigBase64 += '='.repeat(4 - sigPad);
    const sigBytes = Uint8Array.from(atob(sigBase64), c => c.charCodeAt(0));
    const isValid = await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(data));
    if (!isValid) return null;
    const payload = base64urlDecode(payloadB64);
    // Todo token debe vencer: sin exp no se acepta
    if (!payload || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

export function getAuthFromRequest(request) {
  const auth = request.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/);
  return match ? match[1] : null;
}

// Secreto para firmar sesiones. Si no hay JWT_SECRET en Pages, se genera uno aleatorio y se guarda en D1
// (antes había uno fijo en el código: cualquiera podía fabricarse una sesión de administrador).
let _secret = null;
export async function getSecret(env) {
  if (env.JWT_SECRET && String(env.JWT_SECRET).length >= 16) return env.JWT_SECRET;
  if (_secret) return _secret;
  await ensureSchema(env);
  let row = await env.DB.prepare("SELECT value FROM FotoApp_settings WHERE key = 'jwt_secret'").first();
  if (!row) {
    const v = randomHex(32);
    await env.DB.prepare("INSERT OR IGNORE INTO FotoApp_settings (key, value) VALUES ('jwt_secret', ?)").bind(v).run();
    row = await env.DB.prepare("SELECT value FROM FotoApp_settings WHERE key = 'jwt_secret'").first();
  }
  _secret = row.value;
  return _secret;
}

export async function requireAuth(request, env) {
  const token = getAuthFromRequest(request);
  if (!token) return null;
  const payload = await verifyJWT(token, await getSecret(env));
  if (!payload) return null;
  // Si se restableció el acceso (enlace de bienvenida / cambio de contraseña), las sesiones anteriores dejan de valer
  const row = await env.DB.prepare("SELECT value FROM FotoApp_settings WHERE key = 'sessions_valid_after'").first();
  if (row && (payload.ims || 0) < Number(row.value)) return null; // ims = momento de emisión en milisegundos
  return payload;
}

// Crea la sesión (7 días) del usuario
export async function issueToken(env, user) {
  const now = Math.floor(Date.now() / 1000);
  return await createJWT({ sub: user.id, email: user.email, iat: now, ims: Date.now(), exp: now + 60 * 60 * 24 * 7 }, await getSecret(env));
}

// Cierra todas las sesiones emitidas antes de este momento
export async function invalidateSessions(env) {
  const now = String(Date.now());
  await env.DB.prepare("INSERT INTO FotoApp_settings (key, value) VALUES ('sessions_valid_after', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(now).run();
}

// Nombre que se muestra como título del sitio (portafolio): el del dueño; si no lo ha puesto, el de abajo
export const DEFAULT_OWNER_NAME = 'Joabner Quiñones';
export function brandName(name) {
  const n = String(name || '').trim();
  return n && n !== 'Fotógrafo' ? n : DEFAULT_OWNER_NAME;
}

// Limpia y valida los datos de pago móvil / contacto que escribe el fotógrafo
export function cleanPago(b) {
  const t = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  const out = {
    bank: t(b.bank, 60), account: t(b.account, 30), ci: t(b.ci, 20),
    phone: t(b.phone, 20), whatsapp: t(b.whatsapp, 20),
  };
  if (!out.bank || !out.account || !out.ci || !out.phone || !out.whatsapp) return { error: 'Completa banco, cuenta, cédula, teléfono de pago móvil y WhatsApp' };
  if (!/^[0-9 -]{8,30}$/.test(out.account)) return { error: 'La cuenta solo lleva números' };
  if (!/^[A-Za-z]?-?[0-9]{5,12}$/.test(out.ci)) return { error: 'La cédula no es válida (ej. V-12345678)' };
  if (!/^[0-9+ -]{7,20}$/.test(out.phone) || !/^[0-9+ -]{7,20}$/.test(out.whatsapp)) return { error: 'Teléfono o WhatsApp no válido' };
  return { value: out };
}

// Usuario: nombre de acceso (puede ser un correo o cualquier nombre sin espacios)
export function cleanUsername(v) {
  const u = String(v || '').trim().toLowerCase();
  return /^[a-z0-9._@+-]{3,60}$/.test(u) ? u : null;
}

// Límite de intentos por IP y acción (usa D1). Devuelve true si aún puede intentar.
export async function rateLimit(env, request, action, max, windowSec) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const key = `${action}:${ip}`;
    const now = Math.floor(Date.now() / 1000);
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM FotoApp_rate WHERE k = ? AND ts > ?').bind(key, now - windowSec).first();
    if (row && row.n >= max) return false;
    await env.DB.prepare('INSERT INTO FotoApp_rate (k, ts) VALUES (?, ?)').bind(key, now).run();
    if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM FotoApp_rate WHERE ts < ?').bind(now - 86400).run();
    return true;
  } catch (_) {
    return true; // si el limitador falla, no se bloquea el servicio
  }
}

// ─── D1 Schema con prefijo FotoApp_ ─────────────────────────
let _schemaReady = false;

export async function ensureSchema(env) {
  if (_schemaReady) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS FotoApp_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT,
      whatsapp TEXT NOT NULL DEFAULT '',
      pago_movil_bank TEXT DEFAULT '',
      pago_movil_account TEXT DEFAULT '',
      pago_movil_ci TEXT DEFAULT '',
      pago_movil_phone TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS FotoApp_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      date TEXT,
      location TEXT,
      price_per_photo REAL DEFAULT 1.00,
      discount_threshold INTEGER DEFAULT 4,
      discount_percent REAL DEFAULT 10,
      status TEXT DEFAULT 'active',
      cover_image TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS FotoApp_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      r2_key_original TEXT NOT NULL,
      r2_key_preview TEXT NOT NULL,
      thumbnail TEXT,
      dorsal TEXT,
      tags TEXT,
      price REAL DEFAULT 1.00,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS FotoApp_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      client_name TEXT,
      client_phone TEXT,
      client_email TEXT,
      photo_ids TEXT NOT NULL,
      total_amount REAL NOT NULL,
      discount_applied REAL DEFAULT 0,
      status TEXT DEFAULT 'pending',
      payment_screenshot TEXT,
      whatsapp_sent INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS FotoApp_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS FotoApp_rate (k TEXT NOT NULL, ts INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS idx_FotoApp_rate ON FotoApp_rate (k, ts)`,
    // Migración: token para que solo quien creó el pedido pueda adjuntar el comprobante
    `ALTER TABLE FotoApp_orders ADD COLUMN receipt_token TEXT`,
    // Entrega: token aleatorio por pedido (se crea al aprobar) y su vencimiento (epoch en segundos)
    `ALTER TABLE FotoApp_orders ADD COLUMN delivery_token TEXT`,
    `ALTER TABLE FotoApp_orders ADD COLUMN delivery_expires INTEGER`,
  ];
  for (const sql of stmts) {
    try { await env.DB.prepare(sql).run(); } catch (e) { /* exists */ }
  }
  _schemaReady = true;
}

// ─── Pago Móvil config del fotógrafo ────────────────────────

// Número para wa.me: solo dígitos, con código de país y SIN el 0 inicial local.
// 0412 877 8803 -> 584128778803 (Venezuela). Si ya viene con 58 se respeta.
export function waNumber(raw) {
  const d = String(raw || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return '58' + d.slice(1);
  return d;
}

// Comparación en tiempo constante para tokens
export function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 80);
}
