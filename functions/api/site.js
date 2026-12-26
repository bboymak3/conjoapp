// functions/api/site.js — Nombre público del sitio (el del dueño del portafolio)
import { json, ensureSchema, brandName, waNumber, DEFAULT_OWNER_NAME } from '../_lib/shared.js';

export async function onRequestGet(context) {
  try {
    await ensureSchema(context.env);
    const u = await context.env.DB.prepare('SELECT name, whatsapp FROM FotoApp_users ORDER BY id LIMIT 1').first();
    const res = json({ name: brandName(u && u.name), whatsapp: waNumber(u && u.whatsapp) });
    res.headers.set('Cache-Control', 'no-cache');
    return res;
  } catch (_) {
    return json({ name: DEFAULT_OWNER_NAME });
  }
}
