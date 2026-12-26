// functions/api/checkout/index.js — Procesar pedido → WhatsApp
import { cors, json, error, ensureSchema, waNumber, serverError, rateLimit } from '../../_lib/shared.js';

export async function onRequestOptions() {
  return new Response(null, { headers: cors });
}

// POST /api/checkout → crear pedido + retornar URL de WhatsApp
export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    await ensureSchema(env);
    // Anti-spam: 20 pedidos por hora por IP
    if (!(await rateLimit(env, request, 'checkout', 20, 3600))) return error('Demasiados pedidos seguidos. Intenta más tarde.', 429);
    const body = await request.json();

    // OJO: el monto que mande el navegador se ignora; el total se calcula aqui con precios de la BD
    const client_name = String(body.client_name || '').replace(/\s+/g, ' ').trim();
    const client_phone = String(body.client_phone || '').trim();
    const event_id = body.event_id;
    const rawIds = body.photo_ids;

    if (!event_id || !Array.isArray(rawIds) || rawIds.length === 0) {
      return error('event_id y photo_ids son requeridos');
    }
    if (!client_name || !client_phone) {
      return error('Nombre y teléfono del cliente son requeridos');
    }
    if (client_name.length > 80) return error('El nombre es demasiado largo');
    if (!/^[0-9+()\-\s]{7,25}$/.test(client_phone)) return error('El teléfono no es válido');
    // Correo opcional: si viene, debe tener forma válida
    const emailRaw = String(body.client_email || '').trim().toLowerCase();
    if (emailRaw && (emailRaw.length > 120 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(emailRaw))) {
      return error('El correo no es válido');
    }
    const clientEmail = emailRaw || null;

    // Obtener info del evento + fotógrafo
    const event = await env.DB.prepare(
      'SELECT e.*, u.whatsapp, u.pago_movil_bank, u.pago_movil_account, u.pago_movil_ci, u.pago_movil_phone FROM FotoApp_events e JOIN FotoApp_users u ON e.user_id = u.id WHERE e.id = ?'
    ).bind(parseInt(event_id, 10)).first();

    if (!event || event.status !== 'active') return error('Evento no encontrado', 404);

    // Sin datos de pago configurados no se crea el pedido (antes había datos de ejemplo escritos en el código)
    const { pago_movil_bank: bank, pago_movil_account: account, pago_movil_ci: ci, pago_movil_phone: phone, whatsapp } = event;
    if (!bank || !account || !ci || !phone || !waNumber(whatsapp)) {
      return error('El fotógrafo aún no configuró sus datos de pago. Intenta más tarde.', 503);
    }

    // Fotos validas: enteros unicos, activas y del mismo evento. Precio real desde la BD.
    const photo_ids = [...new Set(rawIds.map(n => parseInt(n, 10)))];
    if (photo_ids.length > 200 || photo_ids.some(n => !Number.isInteger(n) || n <= 0)) return error('photo_ids invalidos');
    const marks = photo_ids.map(() => '?').join(',');
    const found = await env.DB.prepare(
      `SELECT id, price FROM FotoApp_photos WHERE event_id = ? AND status = 'active' AND id IN (${marks})`
    ).bind(event.id, ...photo_ids).all();
    const rows = found.results || [];
    if (rows.length !== photo_ids.length) return error('Alguna foto ya no esta disponible o no pertenece a este evento');

    const cents = (x) => Math.round((Number(x) || 0) * 100);
    const subtotalC = rows.reduce((sum, r) => sum + cents(r.price), 0);
    const discountC = (event.discount_threshold && photo_ids.length >= event.discount_threshold)
      ? Math.round(subtotalC * Math.min(100, Math.max(0, Number(event.discount_percent) || 0)) / 100) : 0;
    const total_amount = (subtotalC - discountC) / 100;
    const discount_applied = discountC / 100;

    const receiptToken = crypto.randomUUID();

    // Guardar pedido en D1
    const result = await env.DB.prepare(
      'INSERT INTO FotoApp_orders (event_id, client_name, client_phone, client_email, photo_ids, total_amount, discount_applied, status, payment_screenshot, receipt_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      parseInt(event_id, 10),
      client_name,
      client_phone,
      clientEmail,
      JSON.stringify(photo_ids),
      total_amount,
      discount_applied,
      'pending',
      null,
      receiptToken
    ).run();

    const orderId = result.meta.last_row_id;

    // Datos del pago móvil del fotógrafo

    // Construir mensaje de WhatsApp
    const photoList = photo_ids.map(id => `#foto-${id}`).join(', ');
    // Antes se armaba "58" + "04128778803" (queda el 0 local de más). waNumber lo normaliza.
    const waPhoneFormatted = waNumber(whatsapp);

    const panelUrl = `${new URL(request.url).origin}/admin/dashboard?pedido=${orderId}`;
    const waMsg = `Hola, soy ${client_name}. Quiero comprar ${photo_ids.length} foto(s) del evento "${event.title}":
Fotos: ${photoList}
Total: $${total_amount.toFixed(2)} USD${discount_applied ? ` (descuento aplicado: -$${discount_applied.toFixed(2)})` : ''}

Realicé el pago móvil:
- Banco: ${bank}
- Cuenta: ${account}
- Cédula: ${ci}
- Teléfono: ${phone}
- Monto: $${total_amount.toFixed(2)}

Pedido #${orderId}
Comprobante: ${panelUrl}
Mi WhatsApp: ${client_phone}`;

    const waUrl = `https://wa.me/${waPhoneFormatted}?text=${encodeURIComponent(waMsg)}`;

    return json({
      success: true,
      order_id: orderId,
      receipt_token: receiptToken,
      whatsapp_url: waUrl,
      pago_movil: { bank, account, ci, phone },
      total: total_amount,
    });
  } catch (e) {
    return serverError(e);
  }
}
