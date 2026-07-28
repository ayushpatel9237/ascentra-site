// Edge Function: create-order
// The browser NEVER decides the price. This function looks up each product's
// real price from the database, sums the true total, and asks Razorpay to
// create an order for exactly that amount. Returns the order id + amount so
// the browser can open the Razorpay window bound to a server-trusted amount.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const SUPABASE_URL      = Deno.env.get('SUPABASE_URL')!;
    const SERVICE_KEY       = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const RAZORPAY_KEY_ID   = Deno.env.get('RAZORPAY_KEY_ID')!;
    const RAZORPAY_SECRET   = Deno.env.get('RAZORPAY_KEY_SECRET')!;

    const { items } = await req.json();
    if (!Array.isArray(items) || items.length === 0) {
      return json({ error: 'No items provided' }, 400);
    }

    const db = createClient(SUPABASE_URL, SERVICE_KEY);

    // Look up each product's REAL price + stock from the DB. Never trust the client.
    let totalPaise = 0;
    for (const it of items) {
      if (!it.product_id || !it.qty || it.qty < 1) {
        return json({ error: 'Invalid item in cart' }, 400);
      }
      const { data: product, error } = await db
        .from('products')
        .select('id, price, stock, status')
        .eq('id', it.product_id)
        .eq('status', 'active')
        .single();
      if (error || !product) {
        return json({ error: 'A product in your cart is no longer available' }, 400);
      }
      if ((product.stock || 0) < it.qty) {
        return json({ error: 'Not enough stock for a product in your cart' }, 400);
      }
      totalPaise += Math.round(Number(product.price) * 100) * it.qty;
    }

    if (totalPaise <= 0) return json({ error: 'Cart total is zero' }, 400);

    // Create the Razorpay order for the server-computed amount.
    const auth = 'Basic ' + btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_SECRET}`);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Authorization': auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: totalPaise,
        currency: 'INR',
        receipt: 'asc_' + Date.now(),
      }),
    });
    const rzpOrder = await rzpRes.json();
    if (!rzpRes.ok) {
      return json({ error: 'Razorpay order failed', detail: rzpOrder?.error?.description }, 502);
    }

    return json({
      razorpay_order_id: rzpOrder.id,
      amount: totalPaise,
      currency: 'INR',
      key_id: RAZORPAY_KEY_ID, // public key, safe to send to the browser
    });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
