// database/mcp-date-rules.sql on the production connector script (embedded PostgreSQL, synthetic users only).
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222';
const as='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',bs='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',RES='https://mfd-connect.invalid/mcp';
const day=d=>`2026-10-${String(d).padStart(2,'0')}`;
const diary=(name,n)=>({profile:{name,cal:2200,protein:130,carbs:260,fat:70,days:3},routines:[],checkins:[],chat:[],
 sessions:Array.from({length:30},(_,i)=>({id:`${name}-s${i}`,date:day(i+1),name:'Push',started:Date.UTC(2026,9,i+1,17),finished:Date.UTC(2026,9,i+1,18),
  sets:[{exercise:'Bench Press',type:'warmup',kg:40,reps:10},...[1,2,3].map(()=>({exercise:'Bench Press',type:'normal',kg:60+i,reps:5,done:true})),...(i%2?[1,2,3].map(()=>({exercise:'Dips',reps:10})):[])]})),
 meals:Array.from({length:12},(_,i)=>({id:`${name}-m${i}`,date:day(Math.floor(i/2)+1),cal:i%2?600:400,p:i%2?40:30,c:50,f:10})),
 weights:Array.from({length:8},(_,i)=>({id:`${name}-w${i}`,date:day(i*3+1),kg:70+n-i*0.5})),keep:{me:true}});
(async()=>{
 const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role; create role supabase_auth_admin; create schema auth;
 create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create table auth.refresh_tokens(id bigserial primary key,session_id uuid,user_id varchar(255),revoked boolean);
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated;
 insert into auth.users values('${alice}'),('${bob}'); insert into auth.sessions values('${as}','${alice}'),('${bs}','${bob}');
 insert into auth.refresh_tokens(session_id,user_id,revoked) values('${as}','${alice}',false),('${bs}','${bob}',false);`);
 await db.exec(readFileSync('database/schema.sql','utf8'));
 // Production layout: the sync-metrics function exists, then the single generated production script.
 await db.exec(readFileSync('database/sync-observability.sql','utf8'));
 await db.exec(readFileSync('database/production/mcp-production.sql','utf8'));
 await db.exec("update mfd_mcp.settings set writes_enabled=true");
 await db.exec(`insert into mfd_mcp.clients values('worker'); update mfd_mcp.settings set resource_uri='${RES}';`);
 for(const [u,name,n] of [[alice,'alice',1],[bob,'bob',2]])await db.query('insert into public.forma_workspaces(user_id,payload) values($1,$2::jsonb)',[u,JSON.stringify(diary(name,n))]);
 // Browser session (no client_id) grants sections; the Worker's token (client 'worker') reads/writes for one connection.
 async function as_(user,worker){await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,session_id:user===alice?as:bs,...(worker?{client_id:'worker',aud:RES}:{aud:'authenticated'})})]);await db.exec('set role authenticated');}
 const rpc=async(op,args={})=>(await db.query('select public.mfd_mcp($1,$2::jsonb) as r',[op,JSON.stringify(args)])).rows[0].r;
 const sql=async q=>{await db.exec('reset role');const r=(await db.query(q)).rows;return r;};
 // The change, applied to the production connector (and again: a second run changes nothing).
 const patch=readFileSync('database/mcp-date-rules.sql','utf8');
 const apply=async()=>{await db.exec("reset role");await db.exec(patch);};
 await apply();const once=(await sql("select md5(prosrc) m from pg_proc where proname='add_entry'"))[0].m;
 await apply();assert.equal((await sql("select md5(prosrc) m from pg_proc where proname='add_entry'"))[0].m,once,'safe to run again');
 await as_(alice);await rpc('consent',{client_id:'app-b',permissions:['workouts','nutrition','log_workouts','log_nutrition'],timezone:'Europe/Berlin'});
 await as_(alice,true);const b=args=>({connection:'app-b',...args});
 const K=(await sql("select d::text t,(d-1)::text y,(d+1)::text tm,(d+7)::text t7,(d+8)::text t8 from (select (now() at time zone 'Europe/Berlin')::date d) x"))[0];
 // 1 Oct has "Push" with Bench Press only; 2 Oct has Bench Press and Dips.
 // An older day that already has a workout: a different workout (the afternoon run) is added.
 const run=await rpc('log_workout',b({date:day(1),name:'Run',duration_minutes:30,exercises:[{exercise:'Running',sets:[{duration_seconds:1800,distance_meters:5000}]}]}));
 assert.ok(run.id);
 // The same exercises again on that day is a repeat (case and spaces don't matter), with or without other sets.
 await assert.rejects(rpc('log_workout',b({date:day(1),exercises:[{exercise:' bench PRESS ',sets:[{kg:60,reps:5}]}]})),/already have this workout \(the same exercises\) on 1 Oct 2026/);
 await assert.rejects(rpc('log_workout',b({date:day(2),exercises:[{exercise:'Dips',sets:[{reps:10}]},{exercise:'Bench Press',sets:[{kg:60,reps:5}]}]})),/same exercises/);
 // A subset or a superset of the exercises is a different workout.
 await rpc('log_workout',b({date:day(2),exercises:[{exercise:'Dips',sets:[{reps:12}]}]}));
 await rpc('log_workout',b({date:day(3),exercises:[{exercise:'Bench Press',sets:[{kg:60,reps:5}]},{exercise:'Squat',sets:[{kg:80,reps:5}]}]}));
 // Yesterday and today stay open, even for the same workout twice; the future stays closed.
 for(const d of [K.y,K.y,K.t,K.t])await rpc('log_workout',b({date:d,exercises:[{exercise:'Bench Press',sets:[{kg:60,reps:5}]}]}));
 await assert.rejects(rpc('log_workout',b({date:K.tm,exercises:[{exercise:'Squat',sets:[{reps:5}]}]})),/cannot be in the future/);
 // Meals: planned up to 7 days ahead.
 const meal=(date)=>rpc('log_meal',b({date,meal:'dinner',name:'Egg',amount:1,unit:'serving',kcal:78,protein:6}));
 await meal(K.t7);await assert.rejects(meal(K.t8),/up to 7 days ahead/);
 // Older days for meals keep their rule (one entry per meal there).
 await meal(day(20));await assert.rejects(meal(day(20)),/already have dinner logged on 20 Oct 2026/);
 console.log('PASS mcp date rules: a different workout on an older day is added, the same exercises again refused, yesterday/today open, meals 7 days ahead, safe to run again');
})().catch(e=>{console.error(e);process.exit(1)});
