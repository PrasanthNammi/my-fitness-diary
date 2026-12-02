-- AI connector date rules (2026-12-02): a second workout on an older day, and meals planned a week ahead.
-- 1. A workout logged two or more days later was refused whenever that day already had one ("You already have a
--    workout logged on …"), so a morning gym session blocked the afternoon run. Now only the same workout again is
--    refused: a workout on that day with exactly the same exercises. Yesterday and today stay fully open.
-- 2. Meals may be planned up to 7 days ahead (was 2), the same as the app.
-- Changes mfd_mcp.add_entry in place (each line must be found exactly once, else nothing is changed). Safe to run again.
begin;
do $patch$
declare fn regprocedure := to_regprocedure('mfd_mcp.add_entry(uuid,text,text,jsonb,date)'); old text; new text; def text; n int;
begin
  if fn is null then raise exception 'mfd_mcp.add_entry is missing: run the AI connector scripts first'; end if;
  for old, new in select * from (values
    (' -- Meals may be planned up to two days ahead; workouts and weigh-ins only record the past.
 if operation=''log_meal'' and d>today+2 then
  raise exception ''Meals can be planned up to 2 days ahead (today is %)''',
     ' -- Meals may be planned up to 7 days ahead; workouts and weigh-ins only record the past.
 if operation=''log_meal'' and d>today+7 then
  raise exception ''Meals can be planned up to 7 days ahead (today is %)'''),
    (' elsif operation=''log_workout'' and d<today-1 and exists(select 1 from jsonb_array_elements(doc->''sessions'') e where e->>''date''=d::text) then
  raise exception ''You already have a workout logged on %. Older days can only be filled when empty; change it in the app if needed.'', to_char(d,''FMDD Mon YYYY'') using errcode=''22023'';',
     ' -- Older days: a second workout is fine (gym in the morning, a run later); the same exercises again is a repeat.
 elsif operation=''log_workout'' and d<today-1 and jsonb_typeof(args->''exercises'')=''array'' and exists(select 1 from jsonb_array_elements(doc->''sessions'') e
   where e->>''date''=d::text and jsonb_typeof(e->''sets'')=''array''
     and (select array_agg(distinct lower(btrim(s->>''exercise'')) order by lower(btrim(s->>''exercise''))) from jsonb_array_elements(e->''sets'') s)
       = (select array_agg(distinct lower(btrim(x->>''exercise'')) order by lower(btrim(x->>''exercise''))) from jsonb_array_elements(args->''exercises'') x)) then
  raise exception ''You already have this workout (the same exercises) on %. To change it, edit it in the app.'', to_char(d,''FMDD Mon YYYY'') using errcode=''22023'';')
  ) v(old, new) loop
    def := pg_get_functiondef(fn);
    if position(new in def) > 0 then continue; end if;          -- already changed (re-run)
    n := (length(def) - length(replace(def, old, ''))) / length(old);
    if n <> 1 then raise exception 'mfd_mcp.add_entry: expected the line once, found it % times; nothing was changed', n; end if;
    execute replace(def, old, new);
  end loop;
end $patch$;
commit;
