// Edge Function: refund
// Admin-only. Issues a Razorpay refund for a given payment and marks the
// order refunded. Verifies the caller is an admin before doing anything.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
    const SERVICE_KEY     = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const RAZORPAY_KEY_ID = Deno.env.get('RAZORPAY_KEY_ID')!;
    const RAZORPAY_SECRET = Deno.env.get('RAZORPAY_KEY_SECRET')!;

    // Verify caller is an admin.
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    if (!token) return json({ error: 'Not signed in' }, 401);
    const db = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return json({ error: 'Invalid session' }, 401);
    const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') return json({ error: 'Admins only' }, 403);

    const { order_id, payment_id, amount } = await req.json();
    if (!payment_id) return json({ error: 'Missing payment_id' }, 400);

    const auth = 'Basic ' + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_SECRET}`);
    const body: Record<string, unknown> = {};
    if (amount) body.amount = Math.round(Number(amount) * 100); // partial refund in paise

    const res = await fetch(`https://api.razorpay.com/v1/payments/${payment_id}/refund`, {
      method: 'POST',
      headers: { 'Authorization': auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const refund = await res.json();
    if (!res.ok) return json({ error: 'Refund failed', detail: refund?.error?.description }, 502);

    if (order_id) {
      await db.from('orders').update({ payment_status: 'refunded', status: 'cancelled' }).eq('id', order_id);
    }

    return json({ ok: true, refund });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
