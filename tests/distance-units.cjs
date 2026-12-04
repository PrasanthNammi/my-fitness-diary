// Distance per exercise (domain/distance.ts): metres for short-distance exercises, km for the rest; stored in km.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-distance-test.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/domain/distance';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const D=require(out);
assert.equal(D.defaultDistanceUnit('Power Stairs','weight_distance'),'m');assert.equal(D.defaultDistanceUnit('Burpee Broad Jumps','distance_time'),'m');
for(const n of ['Walking Lunge','Dumbbell Lunge','Farmers Carry','Farmer\'s Walk','Sled Push','Sled Drag','Rowing Machine','Rowing','SkiErg','Swimming','Sprint','Yoke Walk','Bear Crawl'])assert.equal(D.defaultDistanceUnit(n),'m',n);
for(const n of ['Running','Treadmill','Cycling','Walking','Hiking','Elliptical Trainer','Stair Machine',null,''])assert.equal(D.defaultDistanceUnit(n),'km',String(n));
assert.equal(D.kmTo(0.04,'m'),40);assert.equal(D.kmTo(5.234,'km'),5.23);
assert.equal(D.toKmFrom(40,'m'),0.04);assert.equal(D.toKmFrom(5.2,'km'),5.2);assert.equal(D.toKmFrom(1234.4,'m'),1.2344,'0.1 m, as stored');
assert.equal(D.fmtDistance(0.025,'m'),'25 m');
// Round trip: typing 25 m stores 0.025 km and shows 25 m again.
assert.equal(D.kmTo(D.toKmFrom(25,'m'),'m'),25);
console.log('PASS distance units: m for lunges, carries, sleds, rowing, swims, sprints; km otherwise; stored in km');


// Feet, yards and miles: shown whole (mi to 2 places); typed values round-trip at the 0.1 m kept in the database.
for(const [n,u] of [[100,'ft'],[25,'yd'],[40,'yd'],[3.1,'mi'],[15,'m'],[5.25,'km']])assert.equal(D.kmTo(Math.round(D.toKmFrom(n,u)*10000)/10000,u),n,n+' '+u);
assert.equal(D.fmtDistance(D.toKmFrom(100,'ft'),'ft'),'100 ft');assert.equal(D.kmTo(1.609344,'mi'),1);
assert.ok(D.isDistanceUnit('yd')&&!D.isDistanceUnit('miles'));

// Chosen per exercise in a workout or routine (ExerciseBlock.distanceUnit), saved with it, read back; none: the default.
const out2=path.join(os.tmpdir(),'mfd-distance-compat.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/adapters/compat';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out2,logLevel:'silent',jsx:'automatic',loader:{'.svg':'text','.css':'empty'}});
const C=require(out2);
const set=(i,extra)=>({id:'s'+i,exercise:'Sled Push',catalogId:'sled',group:0,set:i,type:'normal',kg:100,distance_meters:20,tracking:'weight_distance',...extra});
const raw={profile:{onboarded:false},sessions:[],routines:[{id:'r1',name:'Sleds',exercises:[{name:'Sled Push',sets:1,catalogId:'sled',setDetails:[set(1,{mfdDistanceUnit:'yd'})]}]}],folders:[],meals:[],products:[],weights:[],checkins:[],water:{},chat:[],active:null,mfdSettings:{}};
const read=(s)=>C.toDB({state:s,ready:true,user:null},{exercises:[],foods:[]});
let db=read(raw);
assert.equal(db.routines[0].exercises[0].distanceUnit,'yd','read from the routine');
assert.equal(read({...raw,routines:[{...raw.routines[0],exercises:[{...raw.routines[0].exercises[0],setDetails:[set(1,{mfdDistanceUnit:'furlong'})]}]}]}).routines[0].exercises[0].distanceUnit,undefined,'unknown units ignored');
db.routines[0].exercises[0].distanceUnit='ft';
let saved=JSON.parse(JSON.stringify(C.fromDB(db,raw,new Set(['routines']))));
assert.equal(read(saved).routines[0].exercises[0].distanceUnit,'ft','saved and read back');
db.routines[0].exercises[0].distanceUnit=undefined;
saved=JSON.parse(JSON.stringify(C.fromDB(db,raw,new Set(['routines']))));
assert.equal(read(saved).routines[0].exercises[0].distanceUnit,undefined,'back to Default');
// Weight unit per exercise too (kg / lb, like the distance one; none: the person's setting).
db=read(raw);db.routines[0].exercises[0].weightUnit='lb';
saved=JSON.parse(JSON.stringify(C.fromDB(db,raw,new Set(['routines']))));
assert.equal(read(saved).routines[0].exercises[0].weightUnit,'lb','weight unit kept');
assert.equal(read({...raw,routines:[{...raw.routines[0],exercises:[{...raw.routines[0].exercises[0],setDetails:[set(1,{mfdWeightUnit:'stone'})]}]}]}).routines[0].exercises[0].weightUnit,undefined,'only kg or lb');
console.log('PASS distance units: m, km, ft, yd, mi round-trip at 0.1 m; chosen per exercise in a workout or routine and kept; kg/lb per exercise too');
