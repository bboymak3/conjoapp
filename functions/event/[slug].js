export async function onRequestGet(context) {
  const { env, request } = context;
  const html = await env.ASSETS.fetch(new Request(new URL('/event/index.html', request.url)));
  if (!html.ok) return new Response('Template not found', { status: 500 });
  const body = await html.text();
  // Conserva las cabeceras de seguridad de _headers (CSP, nosniff...) que trae la respuesta de los assets
  const headers = new Headers(html.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  headers.delete('Content-Length');
  return new Response(body, { status: 200, headers });
}
