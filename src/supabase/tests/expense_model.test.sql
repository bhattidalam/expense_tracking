begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;

select plan(36);

insert into auth.users (id, email)
values ('e1000000-0000-4000-8000-000000000001', 'test-first@example.test'),
       ('e1000000-0000-4000-8000-000000000002', 'test-second@example.test');

insert into public.accounts (id, owner_id, name, type, subtype, currency)
values ('a1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001',
        'First fictional chequing', 'depository', 'checking', 'CAD'),
       ('a1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002',
        'Second fictional chequing', 'depository', 'checking', 'CAD');

select ok(not has_table_privilege('anon', 'public.accounts', 'SELECT'),
          'anonymous callers lack account access');
select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'),
          'an authenticated user cannot read the private schema');
select ok(not has_function_privilege('authenticated', 'public.claim_plaid_sync(uuid)', 'EXECUTE'),
          'an authenticated user cannot read a job lease or bank token');

set local role authenticated;
set local request.jwt.claim.sub = 'e1000000-0000-4000-8000-000000000001';

select is((select count(*) from public.accounts), 1::bigint, 'first user sees one account');
select is((select name from public.accounts), 'First fictional chequing', 'first user sees their own account');

select throws_ok($test$
  insert into public.transactions
    (owner_id, account_id, reporting_date, amount_minor, currency, merchant, category, idempotency_key)
  values ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002',
          current_date, 500, 'CAD', 'Fictional Store', 'shopping', gen_random_uuid())
$test$, '42501', null, 'manual expense cannot target another user account');

insert into public.transactions
  (owner_id, account_id, reporting_date, amount_minor, currency, merchant, category, idempotency_key)
values ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001',
        current_date, 500, 'CAD', 'Fictional Store', 'shopping', 'c1000000-0000-4000-8000-000000000001');

select is((select count(*) from public.transactions), 1::bigint, 'first user can read their saved expense');
select throws_ok($test$
  insert into public.transactions
    (owner_id, account_id, reporting_date, amount_minor, currency, merchant, category, idempotency_key)
  values ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001',
          current_date, 500, 'CAD', 'Fictional Store', 'shopping', 'c1000000-0000-4000-8000-000000000001')
$test$, '23505', null, 'a repeated manual idempotency key cannot create a duplicate');

set local request.jwt.claim.sub = 'e1000000-0000-4000-8000-000000000002';
select is((select name from public.accounts), 'Second fictional chequing', 'second user sees their own account');
select is((select count(*) from public.transactions), 0::bigint, 'second user cannot read first user expenses');

reset role;
create temporary table claimed_job (job_id uuid, lease_token uuid, connection_id uuid, sync_cursor text);
grant insert, select, delete on claimed_job to service_role;
set local role service_role;

select isnt(public.store_plaid_connection('e1000000-0000-4000-8000-000000000001',
                                          'fixture-item', 'Fictional Institution', 'fixture-ciphertext'),
            null::uuid, 'storing an Item atomically creates a connection');
insert into claimed_job select job_id, lease_token, connection_id, sync_cursor from public.claim_plaid_sync();
select is((select count(*) from claimed_job), 1::bigint, 'storing an Item queues its initial job');
select is((select count(*) from public.claim_plaid_sync()), 0::bigint, 'a live lease prevents a second claim');

select throws_ok($test$
  select public.apply_plaid_sync(
    job_id, lease_token, sync_cursor, 'fixture-invalid-cursor',
    '[{"provider_account_id":"fixture-account","name":"Sandbox Chequing","type":"depository","subtype":"checking","currency":"CAD","available_balance_minor":10000}]',
    '[{"provider_account_id":"missing-account","provider_transaction_id":"fixture-bad","reporting_date":"2026-11-04","amount_minor":1000,"currency":"CAD","merchant":"Fictional Restaurant","category":"food","pending":false,"kind":"purchase"}]',
    '{}'
  ) from claimed_job
$test$, '23514', null, 'invalid transaction data rolls back the complete sync batch');
select is((select count(*) from public.accounts where provider_account_id = 'fixture-account'),
          0::bigint, 'a failed batch leaves even valid account writes unapplied');

select ok(public.apply_plaid_sync(
  job_id, lease_token, sync_cursor, 'fixture-cursor-1',
  '[{"provider_account_id":"fixture-account","name":"Sandbox Chequing","type":"depository","subtype":"checking","currency":"CAD","available_balance_minor":10000}]',
  '[{"provider_account_id":"fixture-account","provider_transaction_id":"fixture-txn","reporting_date":"2026-11-04","amount_minor":1000,"currency":"CAD","merchant":"Fictional Restaurant","category":"food","pending":false,"kind":"purchase"}]',
  '{}'
), 'successful batch retains the same lease and advances the original cursor')
from claimed_job;

select ok(public.queue_plaid_sync('fixture-item') and public.queue_plaid_sync('fixture-item'),
          'duplicate webhook enqueue requests are acknowledged');
delete from claimed_job;
insert into claimed_job select job_id, lease_token, connection_id, sync_cursor from public.claim_plaid_sync();
select is((select sync_cursor from claimed_job), 'fixture-cursor-1', 'next job observes the committed cursor');
select is((select count(*) from public.claim_plaid_sync()), 0::bigint, 'duplicate requests share one durable job');

select ok(public.apply_plaid_sync(job_id, lease_token, sync_cursor, 'fixture-cursor-2',
                                  '[]', '[]', array['fixture-txn']),
          'sync removes Plaid transactions atomically')
from claimed_job;
select is((select count(*) from public.transactions where provider_transaction_id = 'fixture-txn'),
          0::bigint, 'the removed transaction is no longer visible');
select is((select count(*) from claimed_job
           cross join lateral public.get_plaid_connection(
             'e1000000-0000-4000-8000-000000000002', claimed_job.connection_id
           )), 0::bigint, 'service lookup verifies the specified owner');

insert into public.transactions
  (owner_id, account_id, reporting_date, amount_minor, currency, merchant, category, idempotency_key)
select owner_id, id, current_date, 100, 'CAD', 'Fictional Market', 'shopping', gen_random_uuid()
from public.accounts where provider_account_id = 'fixture-account';

select ok(public.begin_plaid_disconnect('e1000000-0000-4000-8000-000000000001', connection_id) is not null,
          'authorized disconnect begins for the selected Item')
from claimed_job;
select ok(public.finish_plaid_disconnect('e1000000-0000-4000-8000-000000000001', connection_id),
          'disconnect removes the connection')
from claimed_job;
select is((select account_id from public.transactions where merchant = 'Fictional Market'),
          null::uuid, 'disconnect keeps manual history and detaches its account');
select is((select count(*) from public.accounts where provider_account_id = 'fixture-account'),
          0::bigint, 'disconnect removes the linked account');

select isnt(public.store_plaid_connection('e1000000-0000-4000-8000-000000000001',
                                          'fixture-not-ready', 'Fictional Institution', 'fixture-ciphertext'),
            null::uuid, 'store a second Item to check delayed and failed updates');
delete from claimed_job;
insert into claimed_job select job_id, lease_token, connection_id, sync_cursor from public.claim_plaid_sync();

select ok(public.apply_plaid_sync(job_id, lease_token, sync_cursor, '', '[]', '[]', '{}', false),
          'an initial sync that is not ready can persist without confirming its snapshot')
from claimed_job;
select is((select status from public.connection_statuses where id = claimed_job.connection_id),
          'syncing', 'a not-ready Item still appears to be syncing')
from claimed_job;
select is((select last_successful_sync_at from public.connection_statuses where id = claimed_job.connection_id),
          null::timestamptz, 'an initial not-ready Item has no completed snapshot')
from claimed_job;
select is((select count(*) from public.claim_plaid_sync()), 0::bigint, 'not-ready polling has a delay');

update private.plaid_sync_jobs set run_after = now() where id = (select job_id from claimed_job);
delete from claimed_job;
insert into claimed_job select job_id, lease_token, connection_id, sync_cursor from public.claim_plaid_sync();
select ok(public.fail_plaid_sync(job_id, lease_token, false, true), 'a provider login error is recorded')
from claimed_job;
select is((select status from public.connection_statuses where id = claimed_job.connection_id),
          'reauth_required', 'the user can see that the Item needs reconnection')
from claimed_job;
select ok(not public.queue_plaid_sync('fixture-not-ready'),
          'a webhook does not restart sync before reconnection');
select ok(public.resume_plaid_connection('e1000000-0000-4000-8000-000000000001', connection_id),
          'successful reconnection queues the Item again')
from claimed_job;
select is((select count(*) from public.claim_plaid_sync()), 1::bigint,
          'a worker can immediately claim the resumed job');

select * from finish();
rollback;
