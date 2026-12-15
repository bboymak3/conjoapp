// functions/_lib/shared.js — ConjoApp utilidades compartidas
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const cors = corsHeaders;

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function error(message, status = 400) {
  return json({ error: message }, status);
}

// ─── PBKDF2 password hashing ───────────────────────────────
const enc = () => new TextEncoder();

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
  const hashBuf = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

export async function verifyPassword(password, storedHash) {
  if (storedHash.startsWith('pbkdf2$')) {
    const [, iterations, saltHex, expectedHash] = storedHash.split('$');
    const salt = new Uint8Array(saltHex.match(/.{2}/g).map(b => parseInt(b, 16)));
    const key = await crypto.subtle.importKey('raw', enc().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
    const hashBuf = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: parseInt(iterations, 10), hash: 'SHA-256' }, key, 256);
    const computedHash = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
    return computedHash === expectedHash;
  }
  // Legacy SHA-256
  const msgBuffer = enc().encode(password + 'conjoapp_salt_2026');
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const oldHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
  return oldHash === storedHash;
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
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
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
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export function getAuthFromRequest(request) {
  const auth = request.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/);
  return match ? match[1] : null;
}

export async function requireAuth(request, env) {
  const token = getAuthFromRequest(request);
  if (!token) return null;
  const secret = env.JWT_SECRET || 'conjoapp_default_secret_2026';
  return await verifyJWT(token, secret);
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
      whatsapp TEXT NOT NULL DEFAULT '56900000000',
      pago_movil_bank TEXT DEFAULT 'Banco de Venezuela',
      pago_movil_account TEXT DEFAULT '01020301836830000',
      pago_movil_ci TEXT DEFAULT '30183683',
      pago_movil_phone TEXT DEFAULT '04128778803',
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
export const PAGO_MOVIL = {
  bank: 'Banco de Venezuela',
  bank_code: '0102',
  account: '01020301836830000',
  ci: '30183683',
  phone: '04128778803',
  whatsapp: '04128778803',
};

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
