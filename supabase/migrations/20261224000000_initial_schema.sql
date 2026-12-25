create table public.categories (
  id text primary key,
  name text not null unique
);

create table public.items (
  id text primary key,
  description text not null,
  category_id text references public.categories(id) on delete set null,
  image text not null default '',
  unit text not null,
  quantity integer not null default 0,
  price numeric(12, 2) not null default 0,
  reorder integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.customers (
  id text primary key,
  name text not null,
  account text not null unique,
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  borrowed numeric(12, 2) not null default 0,
  credited_date date,
  signature text not null default '',
  documents jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.customer_items (
  id uuid primary key default gen_random_uuid(),
  customer_id text not null references public.customers(id) on delete cascade,
  description text not null,
  quantity integer not null,
  unit text not null,
  subtotal numeric(12, 2) not null,
  interest_rate numeric(8, 2) not null default 0,
  total numeric(12, 2) not null
);

create table public.repayments (
  id text primary key,
  customer_id text not null references public.customers(id) on delete cascade,
  date date not null,
  amount numeric(12, 2) not null,
  method text not null,
  specific text not null default ''
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  receipt text not null unique,
  date date not null,
  customer_id text references public.customers(id) on delete set null,
  customer_name text not null,
  payment text not null,
  subtotal numeric(12, 2) not null,
  tax numeric(12, 2) not null default 0,
  discount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null,
  created_at timestamptz not null default now()
);

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  item_id text references public.items(id) on delete set null,
  description text not null,
  quantity integer not null,
  unit text not null,
  price numeric(12, 2) not null,
  cost numeric(12, 2) not null
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  reference text not null,
  account text not null,
  description text not null,
  debit numeric(12, 2) not null default 0,
  credit numeric(12, 2) not null default 0
);

create table public.app_users (
  username text primary key,
  name text not null,
  role text not null check (role in ('admin', 'member')),
  status text not null check (status in ('accepted', 'pending', 'suspended')),
  password_hash text not null
);

alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.customers enable row level security;
alter table public.customer_items enable row level security;
alter table public.repayments enable row level security;
alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;
alter table public.journal_entries enable row level security;
alter table public.app_users enable row level security;
