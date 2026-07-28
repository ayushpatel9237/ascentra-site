// Edge Function: verify-payment
// This is the trust anchor. It cryptographically verifies that the payment
// really happened (using Razorpay's signature) BEFORE writing any order.
// A faked success response from a tampered browser will fail the signature
// check here and never become a real order.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createHmac } from 'node:crypto';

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
    const RAZORPAY_SECRET = Deno.env.get('RAZORPAY_KEY_SECRET')!;

    const {
      razorpay_order_id, razorpay_payment_id, razorpay_signature,
      customer_id, delivery, items,
    } = await req.json();

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return json({ error: 'Missing payment fields' }, 400);
    }

    // 1. VERIFY SIGNATURE — the core security check.
    const expected = createHmac('sha256', RAZORPAY_SECRET)
      .update(razorpay_order_id + '|' + razorpay_payment_id)
      .digest('hex');
    if (expected !== razorpay_signature) {
      return json({ error: 'Payment verification failed', detail: 'Signature mismatch' }, 400);
    }

    const db = createClient(SUPABASE_URL, SERVICE_KEY);

    // 2. Re-compute the real total from DB prices (never trust client amounts).
    let total = 0;
    const lineItems: any[] = [];
    for (const it of items) {
      const { data: product } = await db
        .from('products')
        .select('*, stores(commission_percent, seller_id, name)')
        .eq('id', it.product_id).single();
      if (!product) return json({ error: 'Product missing at save time' }, 400);
      const lineTotal = Number(product.price) * it.qty;
      total += lineTotal;
      const commissionPct = product.stores?.commission_percent || 10;
      const commission = Math.round(lineTotal * commissionPct / 100);
      lineItems.push({
        product, qty: it.qty, lineTotal, commission,
        sellerAmt: lineTotal - commission, commissionPct,
      });
    }

    // 3. Write the order (paid + verified).
    const { data: order, error: orderErr } = await db.from('orders').insert({
      customer_id,
      total_amount: total,
      payment_status: 'paid',
      payment_method: 'razorpay',
      razorpay_payment_id,
      razorpay_order_id,
      delivery_name: delivery?.name,
      delivery_phone: delivery?.phone,
      delivery_address: (delivery?.line1 || '') + (delivery?.line2 ? ', ' + delivery.line2 : ''),
      delivery_city: delivery?.city,
      delivery_state: delivery?.state,
      delivery_pincode: delivery?.pincode,
      items_snapshot: lineItems.map(li => ({
        product_id: li.product.id, product_name: li.product.name,
        quantity: li.qty, unit_price: li.product.price, total_price: li.lineTotal,
      })),
      status: 'confirmed',
    }).select().single();
    if (orderErr) return json({ error: 'Order save failed', detail: orderErr.message }, 500);

    // 4. Write each order_item + decrement stock atomically, per item.
    for (const li of lineItems) {
      await db.from('order_items').insert({
        order_id: order.id,
        product_id: li.product.id,
        store_id: li.product.store_id,
        seller_id: li.product.stores?.seller_id || null,
        product_name: li.product.name,
        quantity: li.qty,
        unit_price: li.product.price,
        total_price: li.lineTotal,
        commission_percent: li.commissionPct,
        commission_amount: li.commission,
        seller_amount: li.sellerAmt,
        seller_status: 'new',
      });
      await db.rpc('decrement_product_stock', { p_product_id: li.product.id, p_qty: li.qty });
    }

    return json({ ok: true, order });
  } catch (e) {
    return json({ error: 'Server error', detail: String(e?.message || e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
