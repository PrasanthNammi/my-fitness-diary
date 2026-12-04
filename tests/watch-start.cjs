// A workout started on the watch (watch 2.0.5) begins there at once with the watch's own ids; when the phone hears of
// it, it starts the same workout (id, start time, exercise and set ids), so everything logged on the watch meanwhile
// fits. Ids that aren't usable are made on the phone. The watch also gets each routine's details to start it alone.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-watch-start.cjs');
esbuild.buildSync({stdin:{contents:`export {workouts,exercises} from './frontend/data/repositories';export {getDB,catalogueLoaded} from './frontend/data/store';export {snapshot} from './frontend/lib/watch';export {applyWorkoutCommand} from './frontend/domain/watchCommands';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent',jsx:'automatic',loader:{'.svg':'text','.css':'empty','.png':'file','.webp':'file','.woff2':'file','.woff':'file'}});
const set=(i)=>({id:'r'+i,exercise:'Bench Press',catalogId:'bench',group:0,set:i,type:'normal',kg:80,reps:8});
let state={profile:{onboarded:true,name:'Test',age:26,sex:'male',height:175,weight:70,target:70,activity:1.55,goal:'Maintain',days:4},
 sessions:[],routines:[{id:'push',name:'Push',exercises:[{name:'Bench Press',sets:2,reps:8,kg:80,rest:90,catalogId:'bench',setDetails:[{kg:80,reps:8,type:'normal'},{kg:80,reps:8,type:'normal'}]}]}],folders:[],meals:[],products:[],weights:[],checkins:[],water:{},active:null},v=0,subs=[];
const bridge={peek:()=>({state,ready:true,version:v,dataVersion:v,user:{id:'synthetic',email:'test@example.invalid'}}),catalogue:()=>({foods:[],exercises:[]}),subscribe:f=>{subs.push(f);return()=>{}},set:next=>{state=next;v++;subs.forEach(f=>f())}};
global.document={getElementById:()=>({contentWindow:{MFDBridge:bridge}})};global.window={addEventListener(){}};global.navigator={userAgent:''};global.location={origin:'https://mfd.example'};
const {workouts,exercises,getDB,catalogueLoaded,snapshot,applyWorkoutCommand}=require(out);

// The watch's ids and start time are kept.
const r=getDB().routines[0], started=Date.now()-5*60_000;
workouts.start(r,{id:'wWATCH000000000000001',startedAt:started,blockIds:['wBLOCK00000000000001'],setIds:[['wSET0000000000000001','wSET0000000000000002']]});
catalogueLoaded(); // read back from the stored diary, as after a reload
let a=getDB().active;
assert.equal(a.id,'wWATCH000000000000001');assert.equal(a.startedAt,started);assert.equal(a.routineId,'push');
assert.equal(a.exercises[0].id,'wWATCH000000000000001:0','exercises are named by position, as the watch now names them too');assert.deepEqual(a.exercises[0].sets.map(s=>s.id),['wSET0000000000000001','wSET0000000000000002']);
// A set logged on the watch meanwhile fits.
const changed=applyWorkoutCommand(a,{v:1,id:'c1',type:'logSet',workoutId:a.id,block:'wBLOCK00000000000001',set:'wSET0000000000000001',at:started+60_000,values:{weightKg:82.5,reps:8}},{history:[],now:Date.now(),newId:()=>'x',exercise:()=>null,defaultRestSec:90});
assert.ok(changed);assert.equal(a.exercises[0].sets[0].weightKg,82.5,'an exercise id the phone renamed: found by its set');
assert.ok(applyWorkoutCommand(a,{v:1,id:'c2',type:'logSet',workoutId:a.id,block:'wWATCH000000000000001:0',set:'wSET0000000000000002',at:started+120_000,values:{weightKg:85,reps:6}},{history:[],now:Date.now(),newId:()=>'y',exercise:()=>null,defaultRestSec:90}),'by its position name');
workouts.discard();
// Unusable ids (missing, odd, repeated) and start times (future, days ago) are made on the phone.
workouts.start(r,{id:'bad id!',startedAt:Date.now()+60_000,blockIds:[],setIds:[['same-id-123','same-id-123']]});
a=getDB().active;
assert.notEqual(a.id,'bad id!');assert.ok(Math.abs(a.startedAt-Date.now())<5000,'now');
assert.equal(a.exercises[0].sets[0].id,'same-id-123');assert.notEqual(a.exercises[0].sets[1].id,'same-id-123','no repeats');
workouts.discard();
workouts.start(null,{startedAt:Date.now()-3*86_400_000});
assert.ok(Math.abs(getDB().active.startedAt-Date.now())<5000,'too long ago: now');
workouts.discard();
workouts.start(r);assert.ok(getDB().active.id,'without the watch as before');workouts.discard();
// The watch gets each routine's details: exercise, tracking, rest, and each set's type, planned and last values.
const s=snapshot(getDB(),exercises,[]);
const ex=s.routines[0].exercises[0];
assert.equal(ex.name,'Bench Press');assert.equal(ex.sets,2);assert.equal(ex.restSec,90);assert.ok(ex.tracking);
assert.equal(ex.plan.length,2);assert.equal(ex.plan[0].type,'normal');assert.equal(ex.plan[0].t.weightKg,80);assert.equal(ex.plan[0].t.reps,8);
console.log('PASS watch start: the phone takes the watch\'s workout, exercise and set ids and start time; bad ones are replaced; routines carry their details');
