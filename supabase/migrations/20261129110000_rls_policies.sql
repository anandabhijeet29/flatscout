-- FlatScout Phase 1: access control.
--
-- Two layers, so one mistake can't open a table:
--   1. Table privileges (GRANT/REVOKE): which operations a role may attempt.
--   2. Row-level security policies: which rows those operations may touch.
--
-- Roles: `anon` (no session), `authenticated` (signed in). `service_role`
-- bypasses RLS and is only used server-side; it must never reach the browser.
--
-- Policies call `(select auth.uid())` rather than `auth.uid()` so Postgres
-- evaluates it once per statement instead of once per row.

-- ---------------------------------------------------------------------------
-- 1. Privileges
-- ---------------------------------------------------------------------------
-- Supabase grants everything on public tables to anon/authenticated by
-- default. Start from nothing and grant only what the app needs.
revoke all on
  public.micro_markets,
  public.apartments,
  public.weight_profiles,
  public.market_notes,
  public.site_visit_logs
from anon, authenticated;

-- Reference data: readable by everyone, writable only by service_role
-- (migrations, seed, the future data pipeline).
grant select on public.micro_markets to anon, authenticated;

-- Private tracker tables: signed-in users only.
grant select, insert, update, delete on public.apartments to authenticated;
grant select, insert, update on public.weight_profiles to authenticated;
grant select, insert, update, delete on public.market_notes to authenticated;
grant select, insert, update, delete on public.site_visit_logs to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Policies
-- ---------------------------------------------------------------------------

-- micro_markets: public read
create policy "micro_markets are readable by everyone"
  on public.micro_markets for select
  to anon, authenticated
  using (true);

-- apartments: owner only
create policy "owners read their apartments"
  on public.apartments for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owners add apartments for themselves"
  on public.apartments for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- `using` picks rows the owner may change (archived ones are locked, as in
-- the Firestore rules); `with check` stops ownership being handed to someone else.
create policy "owners update their non-archived apartments"
  on public.apartments for update
  to authenticated
  using (user_id = (select auth.uid()) and status <> 'Archived')
  with check (user_id = (select auth.uid()));

-- Archived apartments can still be deleted.
create policy "owners delete their apartments"
  on public.apartments for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- weight_profiles: owner only, no delete (reset by updating to defaults)
create policy "owners read their weights"
  on public.weight_profiles for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owners create their weights"
  on public.weight_profiles for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owners update their weights"
  on public.weight_profiles for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- market_notes: owner only
create policy "owners read their market notes"
  on public.market_notes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owners add market notes"
  on public.market_notes for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owners update their market notes"
  on public.market_notes for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owners delete their market notes"
  on public.market_notes for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- site_visit_logs: owner only. The composite FK to apartments (id, user_id)
-- already guarantees the apartment belongs to the same user.
create policy "owners read their site visits"
  on public.site_visit_logs for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owners add site visits"
  on public.site_visit_logs for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owners update their site visits"
  on public.site_visit_logs for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owners delete their site visits"
  on public.site_visit_logs for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Immutable columns
-- ---------------------------------------------------------------------------
-- created_at is set once; a client-supplied change is ignored, as with
-- updated_at. (user_id changes are already blocked by the policies above.)
create or replace function public.apartments_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.possession_year > extract(year from now())::int + 1 then
    raise exception 'possession_year % is more than one year in the future', new.possession_year
      using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
