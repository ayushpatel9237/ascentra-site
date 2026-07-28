# Ascentra — Complete Setup Guide
## From zero to live in 7 steps

---

## WHAT YOU HAVE

```
ascentra_v2/
├── index.html              ← Customer website (all pages)
├── seller.html             ← Seller portal (apply, dashboard, products, orders)
├── admin.html              ← Your admin panel (approve sellers, manage payouts)
├── supabase_schema.sql     ← Full database (run once in Supabase)
├── js/
│   ├── config.js           ← YOUR CREDENTIALS GO HERE (only file you edit)
│   ├── api.js              ← All database functions
│   └── payments.js         ← Razorpay checkout
└── SETUP_GUIDE.md          ← This file
```

---

## STEP 1 — Set up Supabase (15 minutes)

You already have a Supabase account. Now:

**1a. Create a new project**
- Go to supabase.com → New Project
- Name it: ascentra
- Choose a region close to India (Mumbai or Singapore)
- Set a strong database password — save it somewhere safe
- Wait ~2 minutes for it to set up

**1b. Run the database schema**
- In your project, go to: SQL Editor → New Query
- Open `supabase_schema.sql` from this folder
- Copy everything and paste it into the editor
- Click Run
- You should see "Success" — your 10 tables are created

**1c. Create storage buckets**
Go to your Supabase project → Storage → New Bucket, create these 4:
- `product-images` — toggle Public ON
- `glb-models` — toggle Public ON  
- `store-assets` — toggle Public ON
- `ai-inputs` — toggle Public OFF (private)

**1d. Enable Google Auth (for login)**
- Go to: Authentication → Providers → Google
- Enable it
- You need a Google OAuth Client ID (free from Google Cloud Console)
- Instructions: supabase.com/docs/guides/auth/social-login/auth-google

**1e. Enable Phone OTP (for Indian users)**
- Go to: Authentication → Providers → Phone
- Enable it
- You need a Twilio account (or use MSG91 which is cheaper for India)
- For MSG91: supabase.com/docs/guides/auth/phone-login

**1f. Get your API keys**
- Go to: Settings → API
- Copy: Project URL (looks like https://xxxxx.supabase.co)
- Copy: anon public key (long string starting with eyJ...)

**1g. Make yourself admin**
- Go to: Authentication → Users
- Sign up with your email first (or use Google)
- Copy your User UUID (click on your user to see it)
- Go to: SQL Editor → New Query
- Run: `UPDATE public.profiles SET role = 'admin' WHERE id = 'PASTE-YOUR-UUID-HERE';`

---

## STEP 2 — Set up Razorpay (20 minutes)

You're registering now. When done:

**2a. After registration**
- Go to razorpay.com → Settings → API Keys
- Generate Test Keys first
- Copy: Key ID (starts with rzp_test_)
- Copy: Key Secret (starts with something long — NEVER put this in frontend code)

**2b. Create a Supabase Edge Function for payment (the safe way)**
This is so the secret key stays on the server, not in your website:
- Install Supabase CLI: `npm install -g supabase`
- Run: `supabase functions new create-razorpay-order`
- Add this code to the function (I'll write it for you when you're ready)
- Deploy: `supabase functions deploy create-razorpay-order`

**2c. For now — test mode works**
In test mode you can complete full test payments using:
- Card: 4111 1111 1111 1111, any future date, any CVV
- UPI: success@razorpay
No real money moves in test mode.

---

## STEP 3 — Get Meshy AI key (5 minutes)

- Go to meshy.ai
- Sign up (free tier available)
- Go to API → Generate API Key
- Copy the key (starts with msy_)

---

## STEP 4 — Fill in config.js (5 minutes)

Open `js/config.js` and replace the placeholder values:

```javascript
supabase: {
  url: 'https://YOUR-ACTUAL-PROJECT-ID.supabase.co',
  anonKey: 'YOUR-ACTUAL-ANON-KEY',
},
razorpay: {
  keyId: 'rzp_test_YOUR-ACTUAL-KEY',
},
meshy: {
  apiKey: 'msy_YOUR-ACTUAL-KEY',
}
```

Save the file. That's the only file with credentials.

---

## STEP 5 — Test everything locally (10 minutes)

Open a terminal in your ascentra_v2 folder and run:
```
python3 -m http.server 8000
```

Open http://localhost:8000 in your browser.

**Test checklist:**
- [ ] Home page loads with products
- [ ] Search works
- [ ] Product page opens
- [ ] "Open the Shop" button opens portal
- [ ] Shop world loads with all products
- [ ] Tap an item — popup opens
- [ ] Go to seller.html — login works
- [ ] Seller can fill out Add Product form
- [ ] Go to admin.html — you can see applications
- [ ] Approve a demo application
- [ ] Payment flow (test mode) completes

---

## STEP 6 — Deploy to Netlify (5 minutes)

You already have a Netlify account.

**Option A — Drag and drop (easiest):**
- Go to netlify.com → Sites
- Drag your entire `ascentra_v2` folder onto the page
- Netlify gives you a URL like: random-name.netlify.app

**Option B — Custom domain:**
- After deploying, go to Domain Settings
- Add custom domain: ascentra.in (or .com or whatever you buy)
- Buy it from GoDaddy/Namecheap — about ₹800-1200/year
- Follow Netlify's DNS instructions

**Update config.js with your live URL:**
```javascript
app: {
  url: 'https://ascentra.in', // update this
}
```
Re-deploy after updating.

---

## STEP 7 — Go live checklist

Before you share with real customers:

**Supabase:**
- [ ] All 4 storage buckets created
- [ ] Google Auth working
- [ ] Phone OTP working
- [ ] You are admin (can access admin.html)

**Razorpay:**
- [ ] Switch from test keys to live keys in config.js
- [ ] Test payment with a real card (₹1 test)
- [ ] Bank account added for receiving money

**Content:**
- [ ] At least 3-5 real sellers onboarded and approved
- [ ] Each seller has at least 5-10 products with real images
- [ ] At least one seller has a 3D model (.glb) for their desk

**Netlify:**
- [ ] Custom domain connected (optional but looks professional)
- [ ] HTTPS is on (Netlify does this automatically)

---

## WHAT I WILL BUILD NEXT FOR YOU

When you're ready:

1. **Supabase Edge Function** for Razorpay (the server-side part)
2. **Meshy AI integration** in seller portal (actual API call)
3. **Order tracking emails** via Resend
4. **SMS notifications** via MSG91
5. **The 3D model viewer** with actual .glb files in the shop
6. **Mobile app** (React Native or PWA)

---

## QUICK REFERENCE

| URL | What it is |
|-----|-----------|
| yourdomain.com | Customer marketplace |
| yourdomain.com/seller.html | Seller portal |
| yourdomain.com/admin.html | Your admin panel |
| supabase.com/dashboard | Your database |
| razorpay.com/dashboard | Your payments |
| netlify.com/sites | Your hosting |

---

## IF SOMETHING BREAKS

Come back and tell me exactly:
- Which page broke
- What error you see (copy the exact message)
- What you were doing when it broke

I'll fix it.
