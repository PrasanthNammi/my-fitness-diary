-- Read-only: one line per schema with a fingerprint of its functions, tables/columns and policies. Run it on staging
-- and on production before a release (RELEASING.md, "Database: staging first"); every line must match. A line that
-- differs names the schema that drifted; the detail query at the end lists the objects that differ.
-- Production SQL for a release is run on staging FIRST (mfd_private.staging_run_at), so before the person runs it on
-- production the only expected differences are that release's own SQL files.
with fn as (
  select n.nspname s, p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' o, md5(pg_get_functiondef(p.oid)) h
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','diary','mfd_mcp','mfd_observability','social') and p.prokind='f'
), col as (
  select table_schema s, table_name||'.'||column_name o, md5(data_type||coalesce(column_default,'')||is_nullable) h
  from information_schema.columns where table_schema in ('public','diary','mfd_mcp','mfd_observability','social')
), pol as (
  select schemaname s, tablename||':'||policyname o, md5(coalesce(qual,'')||coalesce(with_check,'')||cmd) h
  from pg_policies where schemaname in ('public','diary','mfd_mcp','mfd_observability','social')
), allx as (select * from (select 'function' k,* from fn union all select 'column',* from col union all select 'policy',* from pol) x
  -- Different on purpose: the connector's own address, and production's backup reader (mfd_private, staging's helpers, is left out).
  where not (s='mfd_mcp' and o='settings.resource_uri') and not (s='public' and o like 'mfd_backup_latest(%'))
select s as schema, count(*) filter (where k='function') functions, count(*) filter (where k='column') columns,
  count(*) filter (where k='policy') policies, md5(string_agg(k||o||h, ',' order by k, o)) fingerprint
from allx group by s order by s;
-- Detail for one schema (replace diary): select k, o, h from (…the allx query…) where s='diary' order by k, o;
