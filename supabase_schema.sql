-- ═══════════════════════════════════════════════════════════
-- ASCENTRA — Complete Supabase Database Schema
-- Run this entire file in your Supabase SQL Editor
-- Go to: supabase.com → your project → SQL Editor → New Query
-- Paste everything below and click Run
-- ═══════════════════════════════════════════════════════════

-- ─── ENABLE EXTENSIONS ───
create extension if not exists "uuid-ossp";

-- ═══════════════════════════════════════════════════════════
-- TABLE 1: PROFILES
-- Every user (customer or seller) gets a profile
-- Automatically created when someone signs up
-- ═══════════════════════════════════════════════════════════
create table public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  email text unique not null,
  full_name text,
  phone text,
  avatar_url text,
  role text not null default 'customer' check (role in ('customer', 'seller', 'admin')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Auto-create profile when user signs up
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ═══════════════════════════════════════════════════════════
-- TABLE 2: SELLER APPLICATIONS
-- When someone applies to sell on Ascentra
-- You review and approve/reject from Admin panel
-- ═══════════════════════════════════════════════════════════
create table public.seller_applications (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  store_name text not null,
  category text not null check (category in ('tech', 'fashion', 'home', 'beauty', 'sports', 'other')),
  experience_type text not null check (experience_type in ('desk', 'try', 'room')),
  description text,
  phone text not null,
  instagram_handle text,
  products_description text,
  status text default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 3: STORES
-- Created when you approve a seller application
-- This IS the seller's shop world
-- ═══════════════════════════════════════════════════════════
create table public.stores (
  id uuid default uuid_generate_v4() primary key,
  seller_id uuid references public.profiles(id) on delete cascade unique,
  application_id uuid references public.seller_applications(id),

  -- Store identity
  name text not null,
  slug text unique not null, -- URL: ascentra.in/store/techvibe
  tagline text,
  description text,
  avatar_url text,
  banner_url text,

  -- Experience type (determines shop world)
  experience_type text not null check (experience_type in ('desk', 'try', 'room')),
  category text not null,

  -- Store stats (auto-updated)
  total_sales integer default 0,
  total_revenue numeric(12,2) default 0,
  rating numeric(3,2) default 0,
  review_count integer default 0,

  -- Trust & compliance
  verified boolean default false,
  commission_percent numeric(5,2) default 10.00, -- Your cut %
  active boolean default true,

  -- Business info (for payouts)
  bank_account_name text,
  bank_account_number text,
  bank_ifsc text,
  gstin text,

  -- Tags shown in shop world
  trust_tags text[] default array['🚚 Free shipping above ₹499', '↩️ 30-day returns', '⚡ Ships in 24hrs'],

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 4: PRODUCTS
-- Every product a seller lists
-- ═══════════════════════════════════════════════════════════
create table public.products (
  id uuid default uuid_generate_v4() primary key,
  store_id uuid references public.stores(id) on delete cascade,
  seller_id uuid references public.profiles(id) on delete cascade,

  -- Basic info
  name text not null,
  description text,
  short_desc text, -- shown in popup
  category text,

  -- Pricing
  price numeric(10,2) not null check (price > 0),
  mrp numeric(10,2) not null check (mrp >= price),
  stock integer default 0,

  -- Media
  images text[] default '{}', -- array of Supabase Storage URLs
  glb_url text, -- 3D model URL (from Meshy AI)
  glb_status text default 'none' check (glb_status in ('none', 'processing', 'ready', 'failed')),

  -- Experience placement
  experience_type text check (experience_type in ('desk', 'try', 'room', 'none')),
  is_bestseller boolean default false, -- shown on desk/room/try front row
  desk_position integer, -- 1-6, which spot on the desk

  -- Stats
  view_count integer default 0,
  tap_count integer default 0, -- times tapped in shop world
  sale_count integer default 0,
  rating numeric(3,2) default 0,
  review_count integer default 0,

  -- Status
  status text default 'draft' check (status in ('draft', 'active', 'paused', 'rejected')),

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 5: ORDERS
-- Every purchase made on Ascentra
-- ═══════════════════════════════════════════════════════════
create table public.orders (
  id uuid default uuid_generate_v4() primary key,
  order_number text unique not null, -- ASC-4821 style
  customer_id uuid references public.profiles(id),

  -- Payment
  razorpay_order_id text unique,
  razorpay_payment_id text,
  payment_status text default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  total_amount numeric(10,2) not null,

  -- Delivery address
  delivery_name text not null,
  delivery_phone text not null,
  delivery_address text not null,
  delivery_city text not null,
  delivery_state text not null,
  delivery_pincode text not null,

  -- Status
  status text default 'placed' check (status in ('placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned')),

  -- Tracking
  tracking_number text,
  courier_name text,
  estimated_delivery date,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Auto-generate order number
create or replace function generate_order_number()
returns trigger as $$
begin
  new.order_number := 'ASC-' || lpad(floor(random() * 9000 + 1000)::text, 4, '0');
  return new;
end;
$$ language plpgsql;

create trigger set_order_number
  before insert on public.orders
  for each row execute function generate_order_number();

-- ═══════════════════════════════════════════════════════════
-- TABLE 6: ORDER ITEMS
-- Each product line in an order
-- ═══════════════════════════════════════════════════════════
create table public.order_items (
  id uuid default uuid_generate_v4() primary key,
  order_id uuid references public.orders(id) on delete cascade,
  product_id uuid references public.products(id),
  store_id uuid references public.stores(id),
  seller_id uuid references public.profiles(id),

  -- Snapshot at time of purchase
  product_name text not null,
  product_image text,
  quantity integer not null default 1,
  unit_price numeric(10,2) not null,
  total_price numeric(10,2) not null,

  -- Financials
  commission_percent numeric(5,2) not null,
  commission_amount numeric(10,2) not null, -- goes to Ascentra
  seller_amount numeric(10,2) not null, -- goes to seller

  -- Seller fulfillment status
  seller_status text default 'new' check (seller_status in ('new', 'confirmed', 'packed', 'shipped', 'delivered')),
  seller_notes text,

  created_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 7: PAYOUTS
-- Money owed to sellers
-- You approve and release from Admin panel
-- ═══════════════════════════════════════════════════════════
create table public.payouts (
  id uuid default uuid_generate_v4() primary key,
  seller_id uuid references public.profiles(id),
  store_id uuid references public.stores(id),

  amount numeric(10,2) not null,
  status text default 'pending' check (status in ('pending', 'approved', 'processing', 'paid', 'failed')),

  -- Period covered
  period_start date,
  period_end date,

  -- Payment details
  utr_number text, -- bank transfer reference
  paid_at timestamptz,
  admin_notes text,
  approved_by uuid references public.profiles(id),

  created_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 8: REVIEWS
-- Customer reviews on products
-- ═══════════════════════════════════════════════════════════
create table public.reviews (
  id uuid default uuid_generate_v4() primary key,
  product_id uuid references public.products(id) on delete cascade,
  customer_id uuid references public.profiles(id),
  order_id uuid references public.orders(id),

  rating integer not null check (rating between 1 and 5),
  title text,
  body text,
  verified_purchase boolean default true,

  created_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 9: WISHLISTS
-- Products customers save
-- ═══════════════════════════════════════════════════════════
create table public.wishlists (
  id uuid default uuid_generate_v4() primary key,
  customer_id uuid references public.profiles(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  created_at timestamptz default now(),
  unique(customer_id, product_id)
);

-- ═══════════════════════════════════════════════════════════
-- TABLE 10: AI GENERATION JOBS
-- Tracks Meshy AI 3D generation for each product
-- ═══════════════════════════════════════════════════════════
create table public.ai_jobs (
  id uuid default uuid_generate_v4() primary key,
  product_id uuid references public.products(id) on delete cascade,
  seller_id uuid references public.profiles(id),

  type text not null check (type in ('3d_model', 'try_on')),
  input_files text[] not null, -- uploaded image/video URLs
  meshy_task_id text, -- ID returned by Meshy API

  status text default 'queued' check (status in ('queued', 'processing', 'done', 'failed')),
  output_url text, -- final .glb URL
  error_message text,

  credits_used integer default 1,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz default now()
);

-- ═══════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY — Who can see what
-- ═══════════════════════════════════════════════════════════

alter table public.profiles enable row level security;
alter table public.seller_applications enable row level security;
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payouts enable row level security;
alter table public.reviews enable row level security;
alter table public.wishlists enable row level security;
alter table public.ai_jobs enable row level security;

-- PROFILES: users see their own, admins see all
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);
create policy "Admins can view all profiles" on public.profiles for select using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- STORES: anyone can view active stores (marketplace is public)
create policy "Anyone can view active stores" on public.stores for select using (active = true);
create policy "Sellers can update own store" on public.stores for update using (seller_id = auth.uid());
create policy "Admins can do everything on stores" on public.stores for all using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- PRODUCTS: anyone can view active products
create policy "Anyone can view active products" on public.products for select using (status = 'active');
create policy "Sellers can manage own products" on public.products for all using (seller_id = auth.uid());
create policy "Admins can manage all products" on public.products for all using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- ORDERS: customers see own orders, sellers see their items, admins see all
create policy "Customers can view own orders" on public.orders for select using (customer_id = auth.uid());
create policy "Customers can create orders" on public.orders for insert with check (customer_id = auth.uid());
create policy "Admins can view all orders" on public.orders for all using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- SELLER APPLICATIONS
create policy "Users can create own application" on public.seller_applications for insert with check (user_id = auth.uid());
create policy "Users can view own application" on public.seller_applications for select using (user_id = auth.uid());
create policy "Admins can manage all applications" on public.seller_applications for all using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- PAYOUTS: sellers see own, admins see all
create policy "Sellers can view own payouts" on public.payouts for select using (seller_id = auth.uid());
create policy "Admins can manage all payouts" on public.payouts for all using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- REVIEWS: anyone can read, customers can write
create policy "Anyone can view reviews" on public.reviews for select using (true);
create policy "Customers can create reviews" on public.reviews for insert with check (customer_id = auth.uid());

-- WISHLISTS: customers see own
create policy "Customers can manage own wishlist" on public.wishlists for all using (customer_id = auth.uid());

-- AI JOBS: sellers see own
create policy "Sellers can view own ai jobs" on public.ai_jobs for select using (seller_id = auth.uid());
create policy "Sellers can create ai jobs" on public.ai_jobs for insert with check (seller_id = auth.uid());

-- ═══════════════════════════════════════════════════════════
-- HELPER FUNCTIONS
-- ═══════════════════════════════════════════════════════════

-- Update product rating when review added
create or replace function update_product_rating()
returns trigger as $$
begin
  update public.products set
    rating = (select avg(rating) from public.reviews where product_id = new.product_id),
    review_count = (select count(*) from public.reviews where product_id = new.product_id)
  where id = new.product_id;
  return new;
end;
$$ language plpgsql security definer;

create trigger on_review_created
  after insert on public.reviews
  for each row execute function update_product_rating();

-- Update store stats when order item delivered
create or replace function update_store_stats()
returns trigger as $$
begin
  if new.seller_status = 'delivered' and old.seller_status != 'delivered' then
    update public.stores set
      total_sales = total_sales + new.quantity,
      total_revenue = total_revenue + new.seller_amount
    where id = new.store_id;
    update public.products set
      sale_count = sale_count + new.quantity
    where id = new.product_id;
  end if;
  return new;
end;
$$ language plpgsql security definer;

create trigger on_order_item_updated
  after update on public.order_items
  for each row execute function update_store_stats();

-- ═══════════════════════════════════════════════════════════
-- STORAGE BUCKETS
-- Run these in Supabase Dashboard → Storage → New Bucket
-- (Cannot be done via SQL — do it manually)
-- ═══════════════════════════════════════════════════════════
-- Bucket 1: "product-images"  — Public — for product photos
-- Bucket 2: "glb-models"      — Public — for 3D .glb files
-- Bucket 3: "store-assets"    — Public — banners, avatars
-- Bucket 4: "ai-inputs"       — Private — seller upload videos/photos

-- ═══════════════════════════════════════════════════════════
-- SEED DATA — First admin user
-- Replace 'YOUR_USER_ID' with your actual Supabase user ID
-- Find it in: Authentication → Users → copy your user's UUID
-- ═══════════════════════════════════════════════════════════
-- UPDATE public.profiles SET role = 'admin' WHERE id = 'YOUR_USER_ID';

-- ═══════════════════════════════════════════════════════════
-- DONE. Your database is ready.
-- Next: Open config.js and add your Supabase URL and anon key
-- ═══════════════════════════════════════════════════════════
