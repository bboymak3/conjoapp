// functions/api/orders/mail-test.js — Correo de prueba (solo fotógrafo con sesión)
// Devuelve el motivo real del fallo y qué variables están definidas (solo true/false, nunca los valores).
import { cors, json, error, requireAuth } from '../../_lib/shared.js';
import { sendMail, mailConfigured } from '../../_lib/mail.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// POST /api/orders/mail-test
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const payload = await requireAuth(request, env);
    if (!payload) return error('No autorizado', 401);

    const config = {
      CF_ACCOUNT_ID: Boolean(env.CF_ACCOUNT_ID),
      CF_EMAIL_TOKEN: Boolean(env.CF_EMAIL_TOKEN),
      MAIL_FROM: Boolean(env.MAIL_FROM),
      NOTIFY_EMAIL: Boolean(env.NOTIFY_EMAIL),
    };
    const missing = Object.keys(config).filter(k => !config[k]);
    if (missing.length || !mailConfigured(env)) {
      return json({ ok: false, error: `Faltan variables en Pages (entorno Production): ${missing.join(', ')}`, config });
    }

    const r = await sendMail(env, {
      to: env.NOTIFY_EMAIL,
      subject: 'Prueba de correo — ConjoApp',
      text: 'Si lees esto, el aviso de pedidos por correo funciona.',
      html: '<p>Si lees esto, el aviso de pedidos por correo <b>funciona</b>.</p>',
    });
    return json({ ok: r.ok, error: r.error || null, config });
  } catch (e) {
    return error('Error: ' + e.message, 500);
  }
}
