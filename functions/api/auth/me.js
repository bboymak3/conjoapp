// functions/api/auth/me.js — ¿La sesión guardada en el navegador sigue siendo válida?
// La página de login la usa para saltar directo al panel si ya hay sesión.
import { cors, json, requireAuth } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

export async function onRequestGet(context) {
  try {
    const payload = await requireAuth(context.request, context.env);
    return json({ authenticated: Boolean(payload) });
  } catch (_) {
    return json({ authenticated: false });
  }
}
