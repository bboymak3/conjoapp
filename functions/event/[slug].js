export async function onRequestGet(context) {
  const { env, request } = context;
  const html = await env.ASSETS.fetch(new Request(new URL('/event/index.html', request.url)));
  if (!html.ok) return new Response('Template not found', { status: 500 });
  const body = await html.text();
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate' },
  });
}
