-- Local-only users and fictional accounts for dashboard and ownership checks.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', fixture.id, 'authenticated', 'authenticated',
       fixture.email, extensions.crypt('local-expense-test', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now(),
       '', '', '', '', '', '', '', ''
from (
  values
    ('e0000000-0000-4000-8000-000000000001'::uuid, 'expense-demo@example.test'),
    ('e0000000-0000-4000-8000-000000000002'::uuid, 'expense-second@example.test')
) as fixture(id, email)
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true),
       'email', now(), now()
from auth.users
where id in ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002')
on conflict (provider_id, provider) do nothing;

insert into public.accounts (
  id, owner_id, name, mask, type, subtype, currency,
  available_balance_minor, current_balance_minor, balance_at
)
values
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
   'Fictional Everyday Chequing', '4821', 'depository', 'checking', 'CAD', 584245, 604245, now()),
  ('a0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001',
   'Fictional Rewards Card', '7609', 'credit', 'credit card', 'CAD', null, 124018, now()),
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002',
   'Fictional Secondary Chequing', '6154', 'depository', 'checking', 'CAD', 125000, 132500, now())
on conflict (id) do nothing;

insert into public.transactions (
  id, owner_id, account_id, reporting_date, amount_minor, currency, merchant, category, idempotency_key
)
values
  ('b0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000002', date_trunc('month', now())::date, 8575,
   'CAD', 'Fictional Grocery', 'groceries', 'c0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000002', date_trunc('month', now() - interval '1 month')::date, 7400,
   'CAD', 'Fictional Grocery', 'groceries', 'c0000000-0000-4000-8000-000000000002'),
  ('b0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000003', date_trunc('month', now())::date, 5000,
   'CAD', 'Fictional Transit', 'transport', 'c0000000-0000-4000-8000-000000000003')
on conflict (id) do nothing;
