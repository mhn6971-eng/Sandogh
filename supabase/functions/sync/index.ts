// sync (old token-based endpoint) — closed. All clients use sync-v2 with a Supabase login.
// Kept as a stub so the old shared token can no longer read or write fund data.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};

Deno.serve((req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  return new Response(
    JSON.stringify({ ok: false, error: 'closed', message: 'این روش همگام‌سازی بسته شده است؛ برنامه را به‌روز کنید.' }),
    { status: 410, headers: CORS },
  );
});
