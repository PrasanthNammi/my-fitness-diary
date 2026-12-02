-- Anonymous feature counts for Grafana (2026-12-02): how often MFD AI chats, MFD AI photos, Indian dishes and
-- imported runs/walks/rides are used. One counter per feature and the time of the last use; no user, no content,
-- no request detail is stored. The app calls mfd_note_feature('...') after the thing happened; the totals are
-- exported by mfd_prometheus_metrics() as mfd_feature_uses_total{feature="..."}.
-- Run after database/auth-email-alert.sql. Safe to run again (counts are kept).
begin;
create table if not exists mfd_observability.feature_uses (
 feature text primary key check (feature in ('ai_chat','ai_photo','indian_dish','run_added')),
 total bigint not null default 0,
 last_at timestamptz
);
alter table mfd_observability.feature_uses enable row level security;
revoke all on mfd_observability.feature_uses from public,anon,authenticated;
grant select on mfd_observability.feature_uses to service_role;
insert into mfd_observability.feature_uses(feature) values('ai_chat'),('ai_photo'),('indian_dish'),('run_added') on conflict do nothing;

-- Signed-in people only. Fixed rows, so nothing can grow; unknown names are ignored (an older or newer app never
-- gets an error). Counts are approximate on purpose: at most one per feature per second across everyone.
create or replace function public.mfd_note_feature(feature text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return; end if;
 update mfd_observability.feature_uses f set total=f.total+1,last_at=clock_timestamp()
  where f.feature=mfd_note_feature.feature and (f.last_at is null or f.last_at<clock_timestamp()-interval '1 second');
end $$;
revoke all on function public.mfd_note_feature(text) from public,anon;
grant execute on function public.mfd_note_feature(text) to authenticated;

create or replace function public.mfd_prometheus_metrics()
returns text language sql security invoker set search_path='' as $$
 select '# TYPE mfd_sync_operations_total counter'||chr(10)||
 coalesce((select string_agg('mfd_sync_operations_total{outcome="'||outcome||'"} '||total,chr(10)) from mfd_observability.sync_totals),'')||chr(10)||
 '# TYPE mfd_sync_duration_seconds_sum counter'||chr(10)||
 coalesce((select 'mfd_sync_duration_seconds_sum '||sum(seconds_total) from mfd_observability.sync_totals),'')||chr(10)||
 '# TYPE mfd_db_transactions_total counter'||chr(10)||
 coalesce((select 'mfd_db_transactions_total{outcome="commit"} '||xact_commit||chr(10)||'mfd_db_transactions_total{outcome="rollback"} '||xact_rollback from pg_catalog.pg_stat_database where datname=current_database()),'')||chr(10)||
 '# TYPE mfd_db_connections gauge'||chr(10)||'mfd_db_connections '||(select count(*) from pg_catalog.pg_stat_activity where datname=current_database())||chr(10)||
 '# TYPE mfd_db_max_connections gauge'||chr(10)||'mfd_db_max_connections '||current_setting('max_connections')||chr(10)||
 '# TYPE mfd_auth_email_failures_total counter'||chr(10)||
 coalesce((select 'mfd_auth_email_failures_total '||total from mfd_observability.auth_email_failures),'mfd_auth_email_failures_total 0')||chr(10)||
 '# TYPE mfd_feature_uses_total counter'||chr(10)||
 coalesce((select string_agg('mfd_feature_uses_total{feature="'||feature||'"} '||total,chr(10) order by feature) from mfd_observability.feature_uses),'')||chr(10);
$$;
revoke all on function public.mfd_prometheus_metrics() from public,anon,authenticated;
grant execute on function public.mfd_prometheus_metrics() to service_role;
commit;
notify pgrst,'reload schema';
