create table if not exists public.order_notification_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_key text not null unique,
  event_type text not null check (
    event_type in (
      'order_created',
      'order_confirmed',
      'order_shipped',
      'order_delivered',
      'payment_verified',
      'payment_rejected'
    )
  ),
  channel text not null default 'email' check (channel in ('email', 'sms')),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  provider_message_id text,
  last_error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists order_notification_events_order_id_idx
  on public.order_notification_events(order_id);

alter table public.order_notification_events enable row level security;
revoke all on public.order_notification_events from public, anon, authenticated;
grant all on public.order_notification_events to service_role;
