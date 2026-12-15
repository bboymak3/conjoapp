// functions/_lib/mail.js — Envío de correo con Cloudflare Email Service (REST API)
// Pages Functions no soporta el binding send_email, así que se usa fetch.
// Variables (Pages → Settings): CF_ACCOUNT_ID, CF_EMAIL_TOKEN (secreto), MAIL_FROM, NOTIFY_EMAIL

// Escapa texto del cliente antes de ponerlo en HTML
export function esc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// ArrayBuffer -> base64 por bloques (evita desbordar la pila con archivos grandes)
export function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function mailConfigured(env) {
  return Boolean(env.CF_ACCOUNT_ID && env.CF_EMAIL_TOKEN && env.MAIL_FROM);
}

// Nunca lanza: un fallo de correo no debe romper el flujo del cliente.
export async function sendMail(env, { to, subject, html, text, attachments }) {
  if (!mailConfigured(env)) return { ok: false, error: 'correo no configurado' };
  if (!to) return { ok: false, error: 'sin destinatario' };
  try {
    const body = { from: env.MAIL_FROM, to, subject, html, text };
    if (attachments && attachments.length) body.attachments = attachments;
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID)}/email/sending/send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.CF_EMAIL_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      let detail = '';
      try { detail = JSON.stringify((await res.json()).errors || '').slice(0, 300); } catch (_) { /* sin cuerpo */ }
      console.error('sendMail falló', res.status, detail);
      return { ok: false, error: `HTTP ${res.status} ${detail}` };
    }
    return { ok: true };
  } catch (e) {
    console.error('sendMail error', e && e.message);
    return { ok: false, error: e && e.message };
  }
}
