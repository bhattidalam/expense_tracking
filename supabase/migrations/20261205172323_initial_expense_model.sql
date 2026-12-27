create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_currency text not null default 'CAD' check (display_currency ~ '^[A-Z]{3}$'),
  time_zone text not null default 'America/Toronto'
);

create function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

revoke all on function private.create_profile() from public, anon, authenticated, service_role;

create trigger create_expense_profile
after insert on auth.users
for each row execute function private.create_profile();

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

create table public.connection_statuses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  institution_name text not null check (btrim(institution_name) <> ''),
  status text not null default 'syncing'
    check (status in ('syncing', 'connected', 'error', 'reauth_required', 'disconnecting')),
  last_successful_sync_at timestamptz,
  unique (owner_id, id)
);

create table private.plaid_connections (
  connection_id uuid primary key references public.connection_statuses(id) on delete cascade,
  provider_item_id text not null unique check (provider_item_id <> ''),
  encrypted_access_token text not null check (encrypted_access_token <> ''),
  sync_cursor text,
  status_before_disconnect text
    check (status_before_disconnect in ('syncing', 'connected', 'error', 'reauth_required'))
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  connection_id uuid,
  provider_account_id text,
  name text not null check (btrim(name) <> ''),
  mask text,
  type text not null,
  subtype text,
  currency text check (currency ~ '^[A-Z]{3}$'),
  available_balance_minor bigint,
  current_balance_minor bigint,
  balance_at timestamptz,
  unique (owner_id, id),
  unique (owner_id, id, connection_id),
  unique (connection_id, provider_account_id),
  foreign key (owner_id, connection_id)
    references public.connection_statuses (owner_id, id) on delete cascade,
  check ((connection_id is null) = (provider_account_id is null)),
  check (provider_account_id <> '')
);

create index accounts_owner_connection_idx on public.accounts (owner_id, connection_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid,
  connection_id uuid,
  provider_transaction_id text,
  pending_provider_transaction_id text,
  reporting_date date not null,
  amount_minor bigint not null,
  currency text check (currency ~ '^[A-Z]{3}$'),
  merchant text not null check (btrim(merchant) <> ''),
  category text not null check (btrim(category) <> ''),
  pending boolean not null default false,
  kind text not null default 'purchase'
    check (kind in ('purchase', 'refund', 'transfer', 'payment', 'income', 'other')),
  source text not null default 'manual' check (source in ('manual', 'plaid')),
  idempotency_key uuid,
  unique (owner_id, idempotency_key),
  unique (connection_id, provider_transaction_id),
  foreign key (owner_id, account_id)
    references public.accounts (owner_id, id) on delete cascade,
  foreign key (owner_id, account_id, connection_id)
    references public.accounts (owner_id, id, connection_id) on delete cascade,
  check (
    (source = 'manual'
      and connection_id is null and provider_transaction_id is null
      and pending_provider_transaction_id is null and idempotency_key is not null
      and currency is not distinct from 'CAD' and not pending and kind = 'purchase'
      and amount_minor > 0)
    or
    (source = 'plaid' and account_id is not null and connection_id is not null
      and provider_transaction_id is not null and provider_transaction_id <> ''
      and idempotency_key is null)
  )
);

create index transactions_owner_date_id_idx
  on public.transactions (owner_id, reporting_date desc, id desc);
create index transactions_owner_account_connection_idx
  on public.transactions (owner_id, account_id, connection_id);

create table private.plaid_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null unique
    references private.plaid_connections(connection_id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  run_after timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  requested_again boolean not null default false,
  check (
    (status = 'running' and lease_token is not null and lease_expires_at is not null)
    or (status <> 'running' and lease_token is null and lease_expires_at is null)
  )
);

create index plaid_sync_jobs_ready_idx on private.plaid_sync_jobs (run_after, id)
  where status in ('queued', 'running');

alter table public.profiles enable row level security;
alter table public.connection_statuses enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table private.plaid_connections enable row level security;
alter table private.plaid_sync_jobs enable row level security;

revoke all on public.profiles, public.connection_statuses, public.accounts, public.transactions
  from public, anon, authenticated, service_role;
revoke all on private.plaid_connections, private.plaid_sync_jobs
  from public, anon, authenticated, service_role;

grant select on public.profiles, public.connection_statuses, public.accounts, public.transactions
  to authenticated;
grant insert (owner_id, account_id, reporting_date, amount_minor, currency, merchant,
  category, pending, kind, source, idempotency_key) on public.transactions to authenticated;

grant select, insert, update, delete on public.connection_statuses, public.accounts, public.transactions,
  private.plaid_connections, private.plaid_sync_jobs to service_role;

create policy read_own_profile on public.profiles
for select to authenticated using ((select auth.uid()) = id);

create policy read_own_connection_status on public.connection_statuses
for select to authenticated using ((select auth.uid()) = owner_id);

create policy read_own_accounts on public.accounts
for select to authenticated using ((select auth.uid()) = owner_id);

create policy read_own_transactions on public.transactions
for select to authenticated using ((select auth.uid()) = owner_id);

create policy insert_own_manual_transactions on public.transactions
for insert to authenticated with check (
  source = 'manual'
  and (select auth.uid()) = owner_id
  and exists (
    select 1 from public.accounts
    where accounts.id = transactions.account_id
      and accounts.owner_id = transactions.owner_id
      and accounts.currency = 'CAD'
  )
);

create function private.request_plaid_sync(p_connection_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into private.plaid_sync_jobs as job (connection_id)
  values (p_connection_id)
  on conflict (connection_id) do update set
    status = case when job.status = 'running' then 'running' else 'queued' end,
    attempt_count = case when job.status in ('queued', 'running') then job.attempt_count else 0 end,
    run_after = case when job.status in ('queued', 'running') then job.run_after else now() end,
    requested_again = job.status = 'running';
$$;

revoke all on function private.request_plaid_sync(uuid) from public, anon, authenticated;
grant execute on function private.request_plaid_sync(uuid) to service_role;

create function public.store_plaid_connection(
  p_owner_id uuid, p_provider_item_id text, p_institution_name text, p_encrypted_access_token text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_connection_id uuid := gen_random_uuid();
  existing_connection_id uuid;
begin
  -- Serialize a possible repeated exchange for the same Item across owners.
  perform pg_advisory_xact_lock(hashtextextended(p_provider_item_id, 0));

  select status.id into existing_connection_id
  from private.plaid_connections as connection
  join public.connection_statuses as status on status.id = connection.connection_id
  where connection.provider_item_id = p_provider_item_id
    and status.owner_id = p_owner_id
    and status.status <> 'disconnecting';

  if found then
    return existing_connection_id;
  end if;

  insert into public.connection_statuses (id, owner_id, institution_name)
  values (new_connection_id, p_owner_id, p_institution_name);
  insert into private.plaid_connections (connection_id, provider_item_id, encrypted_access_token)
  values (new_connection_id, p_provider_item_id, p_encrypted_access_token);
  perform private.request_plaid_sync(new_connection_id);
  return new_connection_id;
end;
$$;

create function public.claim_plaid_sync(p_connection_id uuid default null)
returns table (
  job_id uuid, lease_token uuid, connection_id uuid, owner_id uuid, provider_item_id text,
  encrypted_access_token text, sync_cursor text, attempt_count integer
)
language sql
security invoker
set search_path = ''
as $$
  with candidate as (
    select job.id
    from private.plaid_sync_jobs as job
    join public.connection_statuses as status on status.id = job.connection_id
    where (p_connection_id is null or job.connection_id = p_connection_id)
      and status.status not in ('reauth_required', 'disconnecting')
      and (
        (job.status = 'queued' and job.run_after <= now())
        or (job.status = 'running' and job.lease_expires_at <= now())
      )
    order by job.run_after, job.id
    limit 1
    for update of job skip locked
  ),
  claimed as (
    update private.plaid_sync_jobs as job
    set status = 'running', attempt_count = job.attempt_count + 1,
        lease_token = gen_random_uuid(), lease_expires_at = now() + interval '5 minutes',
        requested_again = false
    from candidate
    where job.id = candidate.id
    returning job.id, job.lease_token, job.connection_id, job.attempt_count
  )
  select claimed.id, claimed.lease_token, claimed.connection_id, status.owner_id,
         connection.provider_item_id, connection.encrypted_access_token,
         connection.sync_cursor, claimed.attempt_count
  from claimed
  join private.plaid_connections as connection using (connection_id)
  join public.connection_statuses as status on status.id = claimed.connection_id;
$$;

create function public.apply_plaid_sync(
  p_job_id uuid, p_lease_token uuid, p_expected_cursor text, p_next_cursor text,
  p_accounts jsonb, p_transactions jsonb, p_removed_ids text[], p_initial_ready boolean default true
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target public.connection_statuses%rowtype;
  rerun boolean;
begin
  select status.* into target
  from public.connection_statuses as status
  join private.plaid_sync_jobs as job on job.connection_id = status.id
  where job.id = p_job_id
  for update of status;

  if not found or target.status in ('reauth_required', 'disconnecting') then
    return false;
  end if;

  select job.requested_again into rerun
  from private.plaid_sync_jobs as job
  join private.plaid_connections as connection on connection.connection_id = job.connection_id
  where job.id = p_job_id and job.status = 'running'
    and job.lease_token = p_lease_token and job.lease_expires_at > now()
    and connection.sync_cursor is not distinct from p_expected_cursor
  for update of job;

  if not found then
    return false;
  end if;

  insert into public.accounts (
    owner_id, connection_id, provider_account_id, name, mask, type, subtype, currency,
    available_balance_minor, current_balance_minor, balance_at
  )
  select target.owner_id, target.id, entry.provider_account_id, entry.name, entry.mask,
         entry.type, entry.subtype, entry.currency, entry.available_balance_minor,
         entry.current_balance_minor, entry.balance_at
  from jsonb_to_recordset(p_accounts) as entry (
    provider_account_id text, name text, mask text, type text, subtype text, currency text,
    available_balance_minor bigint, current_balance_minor bigint, balance_at timestamptz
  )
  on conflict (connection_id, provider_account_id) do update set
    name = excluded.name, mask = excluded.mask, type = excluded.type, subtype = excluded.subtype,
    currency = excluded.currency, available_balance_minor = excluded.available_balance_minor,
    current_balance_minor = excluded.current_balance_minor, balance_at = excluded.balance_at;

  delete from public.transactions
  where connection_id = target.id and provider_transaction_id = any (p_removed_ids);

  -- The left join makes a missing account fail the batch, preserving the previous cursor.
  insert into public.transactions (
    owner_id, account_id, connection_id, provider_transaction_id, pending_provider_transaction_id,
    reporting_date, amount_minor, currency, merchant, category, pending, kind, source
  )
  select target.owner_id, account.id, target.id, entry.provider_transaction_id,
         entry.pending_provider_transaction_id, entry.reporting_date, entry.amount_minor,
         entry.currency, entry.merchant, entry.category, entry.pending, entry.kind, 'plaid'
  from jsonb_to_recordset(p_transactions) as entry (
    provider_account_id text, provider_transaction_id text, pending_provider_transaction_id text,
    reporting_date date, amount_minor bigint, currency text, merchant text, category text,
    pending boolean, kind text
  )
  left join public.accounts as account on account.connection_id = target.id
    and account.provider_account_id = entry.provider_account_id
  on conflict (connection_id, provider_transaction_id) do update set
    account_id = excluded.account_id, pending_provider_transaction_id = excluded.pending_provider_transaction_id,
    reporting_date = excluded.reporting_date, amount_minor = excluded.amount_minor,
    currency = excluded.currency, merchant = excluded.merchant, category = excluded.category,
    pending = excluded.pending, kind = excluded.kind;

  delete from public.transactions as pending
  using public.transactions as posted
  where posted.connection_id = target.id and not posted.pending
    and pending.connection_id = posted.connection_id and pending.pending
    and pending.provider_transaction_id = posted.pending_provider_transaction_id;

  update private.plaid_connections
  set sync_cursor = coalesce(nullif(p_next_cursor, ''), sync_cursor)
  where connection_id = target.id;
  update public.connection_statuses
  set status = case when p_initial_ready or target.last_successful_sync_at is not null
                     then 'connected' else 'syncing' end,
      last_successful_sync_at = case when p_initial_ready then now() else target.last_successful_sync_at end
  where id = target.id;
  update private.plaid_sync_jobs
  set status = case when rerun or not p_initial_ready then 'queued' else 'done' end,
      attempt_count = 0,
      run_after = case when p_initial_ready then now() else now() + interval '15 seconds' end,
      requested_again = false,
      lease_token = null, lease_expires_at = null
  where id = p_job_id;
  return true;
end;
$$;

create function public.fail_plaid_sync(
  p_job_id uuid, p_lease_token uuid, p_retryable boolean, p_reauth_required boolean default false
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target public.connection_statuses%rowtype;
  attempts integer;
  retry_scheduled boolean;
begin
  select status.* into target
  from public.connection_statuses as status
  join private.plaid_sync_jobs as job on job.connection_id = status.id
  where job.id = p_job_id
  for update of status;

  if not found or target.status in ('reauth_required', 'disconnecting') then
    return false;
  end if;

  select job.attempt_count into attempts
  from private.plaid_sync_jobs as job
  where job.id = p_job_id and job.status = 'running'
    and job.lease_token = p_lease_token and job.lease_expires_at > now()
  for update of job;

  if not found then
    return false;
  end if;

  retry_scheduled := p_retryable and not p_reauth_required and attempts < 6;
  update private.plaid_sync_jobs
  set status = case when retry_scheduled then 'queued' else 'failed' end,
      run_after = now() + make_interval(secs => 5 * power(2, least(attempts - 1, 5))),
      requested_again = false, lease_token = null, lease_expires_at = null
  where id = p_job_id;

  update public.connection_statuses
  set status = case when p_reauth_required then 'reauth_required' else 'error' end
  where id = target.id;
  return true;
end;
$$;

create function public.queue_plaid_sync(p_provider_item_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_id uuid;
begin
  select status.id into target_id
  from public.connection_statuses as status
  join private.plaid_connections as connection on connection.connection_id = status.id
  where connection.provider_item_id = p_provider_item_id
    and status.status not in ('reauth_required', 'disconnecting')
  for update of status;

  if not found then
    return false;
  end if;

  perform private.request_plaid_sync(target_id);
  return true;
end;
$$;

create function public.get_plaid_connection(p_owner_id uuid, p_connection_id uuid)
returns table (
  connection_id uuid, provider_item_id text, encrypted_access_token text, status text
)
language sql
security invoker
set search_path = ''
as $$
  select status.id, connection.provider_item_id, connection.encrypted_access_token, status.status
  from public.connection_statuses as status
  join private.plaid_connections as connection on connection.connection_id = status.id
  where status.owner_id = p_owner_id and status.id = p_connection_id;
$$;

create function public.resume_plaid_connection(p_owner_id uuid, p_connection_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.connection_statuses as status
  set status = 'syncing'
  from private.plaid_connections as connection
  where status.owner_id = p_owner_id and status.id = p_connection_id
    and connection.connection_id = status.id and status.status <> 'disconnecting';

  if not found then
    return false;
  end if;

  perform private.request_plaid_sync(p_connection_id);
  return true;
end;
$$;

create function public.begin_plaid_disconnect(p_owner_id uuid, p_connection_id uuid)
returns table (
  connection_id uuid, provider_item_id text, encrypted_access_token text, status text
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous_status text;
begin
  select state.status into previous_status
  from public.connection_statuses as state
  join private.plaid_connections as connection on connection.connection_id = state.id
  where state.owner_id = p_owner_id and state.id = p_connection_id
  for update of state;

  if not found then
    return;
  end if;

  if previous_status <> 'disconnecting' then
    update private.plaid_connections as connection
    set status_before_disconnect = previous_status where connection.connection_id = p_connection_id;
    update public.connection_statuses as state set status = 'disconnecting' where state.id = p_connection_id;

    update private.plaid_sync_jobs as job
    set status = 'queued', lease_token = null, lease_expires_at = null, requested_again = false
    where job.connection_id = p_connection_id and job.status = 'running';
  end if;

  return query select * from public.get_plaid_connection(p_owner_id, p_connection_id);
end;
$$;

create function public.finish_plaid_disconnect(p_owner_id uuid, p_connection_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.connection_statuses
  where owner_id = p_owner_id and id = p_connection_id and status = 'disconnecting'
  for update;

  if not found then
    return false;
  end if;

  -- Keep manual history independent of the deleted linked accounts.
  perform 1 from public.accounts
  where owner_id = p_owner_id and connection_id = p_connection_id
  for update;

  update public.transactions as txn set account_id = null
  from public.accounts as account
  where account.connection_id = p_connection_id and account.owner_id = p_owner_id
    and txn.account_id = account.id and txn.owner_id = account.owner_id and txn.source = 'manual';

  delete from public.connection_statuses where id = p_connection_id;
  return true;
end;
$$;

create function public.cancel_plaid_disconnect(p_owner_id uuid, p_connection_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.connection_statuses as status
  set status = connection.status_before_disconnect
  from private.plaid_connections as connection
  where status.owner_id = p_owner_id and status.id = p_connection_id
    and status.status = 'disconnecting' and connection.connection_id = status.id;

  if not found then
    return false;
  end if;

  update private.plaid_connections set status_before_disconnect = null
  where connection_id = p_connection_id;
  return true;
end;
$$;

revoke all on function
  public.store_plaid_connection(uuid, text, text, text),
  public.claim_plaid_sync(uuid),
  public.apply_plaid_sync(uuid, uuid, text, text, jsonb, jsonb, text[], boolean),
  public.fail_plaid_sync(uuid, uuid, boolean, boolean),
  public.queue_plaid_sync(text),
  public.get_plaid_connection(uuid, uuid),
  public.resume_plaid_connection(uuid, uuid),
  public.begin_plaid_disconnect(uuid, uuid),
  public.finish_plaid_disconnect(uuid, uuid),
  public.cancel_plaid_disconnect(uuid, uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.store_plaid_connection(uuid, text, text, text),
  public.claim_plaid_sync(uuid),
  public.apply_plaid_sync(uuid, uuid, text, text, jsonb, jsonb, text[], boolean),
  public.fail_plaid_sync(uuid, uuid, boolean, boolean),
  public.queue_plaid_sync(text),
  public.get_plaid_connection(uuid, uuid),
  public.resume_plaid_connection(uuid, uuid),
  public.begin_plaid_disconnect(uuid, uuid),
  public.finish_plaid_disconnect(uuid, uuid),
  public.cancel_plaid_disconnect(uuid, uuid)
to service_role;
