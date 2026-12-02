create table if not exists public.cartridge_releases (
  id uuid primary key,
  creator text not null,
  cartridge_id text not null check (cartridge_id ~ '^crg-[0-9a-f]{24}$'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('staged', 'prepared', 'signed', 'submitted', 'confirmed', 'published', 'expired', 'failed')),
  revision integer not null check (revision >= 0),
  mint text unique,
  signature text unique,
  published_at timestamptz,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  unique (creator, cartridge_id),
  check (status <> 'published' or (mint is not null and signature is not null and published_at is not null))
);

create index if not exists cartridge_releases_creator_recent
on public.cartridge_releases (creator, created_at desc);

create table if not exists public.cartridge_challenges (
  id uuid primary key,
  creator text not null,
  message text not null,
  expires_at bigint not null
);

create index if not exists cartridge_challenges_expiry
on public.cartridge_challenges (expires_at);

alter table public.cartridge_releases enable row level security;
alter table public.cartridge_challenges enable row level security;
revoke all on public.cartridge_releases, public.cartridge_challenges from public, anon, authenticated;
grant select, insert, update on public.cartridge_releases to service_role;
grant select, insert, delete on public.cartridge_challenges to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crg-assets', 'crg-assets', true, 524288,
  array['application/json', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
