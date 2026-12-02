// database/feature-usage.sql: anonymous feature counts (MFD AI chats and photos, Indian dishes, imported runs).
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
 await db.exec(readFileSync('database/schema.sql','utf8').replace('create extension if not exists pg_cron;',''));
 await db.exec(readFileSync('database/sync-observability.sql','utf8'));
 await db.exec(readFileSync('database/auth-email-alert.sql','utf8'));
 const before=(await db.query('select public.mfd_prometheus_metrics() as m')).rows[0].m;
 const sql=readFileSync('database/feature-usage.sql','utf8');
 await db.exec(sql);
 const metrics=async()=>{await db.exec('reset role');return (await db.query('select public.mfd_prometheus_metrics() as m')).rows[0].m;};
 const count=async(f)=>Number(new RegExp(`mfd_feature_uses_total\\{feature="${f}"\\} (\\d+)`).exec(await metrics())[1]);
 const m0=await metrics();
 assert(m0.startsWith(before),'earlier metrics unchanged and first');
 assert(m0.includes('# TYPE mfd_feature_uses_total counter\nmfd_feature_uses_total{feature="ai_chat"} 0\nmfd_feature_uses_total{feature="ai_photo"} 0\nmfd_feature_uses_total{feature="indian_dish"} 0\nmfd_feature_uses_total{feature="run_added"} 0\n'));
 const as=async(uid,f)=>{await db.exec('set role authenticated');await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false)`);await db.query('select public.mfd_note_feature($1)',[f]);};
 const u='00000000-0000-0000-0000-000000000001';
 // Signed in: counted, at most once a second per feature.
 await as(u,'ai_photo');await as(u,'ai_photo');assert.equal(await count('ai_photo'),1);
 await db.exec("update mfd_observability.feature_uses set last_at=clock_timestamp()-interval '2 seconds'");
 await as(u,'ai_photo');assert.equal(await count('ai_photo'),2);
 await as(u,'run_added');assert.equal(await count('run_added'),1);
 // Unknown names are ignored, no error, no new row; not signed in: nothing counted.
 await as(u,'something_else');await as('', 'ai_chat');
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int n from mfd_observability.feature_uses')).rows[0].n,4);
 assert.equal(await count('ai_chat'),0);
 // anon can't call it; nobody but the metrics reader sees the table or the metrics; no personal columns.
 await db.exec('set role anon');await assert.rejects(db.query("select public.mfd_note_feature('ai_chat')"));
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  await assert.rejects(db.query('select * from mfd_observability.feature_uses'));
  await assert.rejects(db.query('select public.mfd_prometheus_metrics()'));
 }
 await db.exec('reset role');
 assert.deepEqual((await db.query("select column_name from information_schema.columns where table_schema='mfd_observability' and table_name='feature_uses' order by ordinal_position")).rows.map(r=>r.column_name),['feature','total','last_at']);
 await assert.rejects(db.query("insert into mfd_observability.feature_uses(feature) values('x')"));
 // Safe to run again: counts kept.
 await db.exec(sql);assert.equal(await count('ai_photo'),2);
 console.log('PASS feature usage: 4 fixed counters exported after the unchanged metrics, signed-in only, 1 per second per feature, unknown names ignored, no personal columns, safe to run again');
})().catch(e=>{console.error(e);process.exit(1)});
