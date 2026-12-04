// Distance per exercise (domain/distance.ts): metres for short-distance exercises, km for the rest; stored in km.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-distance-test.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/domain/distance';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const D=require(out);
assert.equal(D.defaultDistanceUnit('Power Stairs','weight_distance'),'m');assert.equal(D.defaultDistanceUnit('Burpee Broad Jumps','distance_time'),'m');
for(const n of ['Walking Lunge','Dumbbell Lunge','Farmers Carry','Farmer\'s Walk','Sled Push','Sled Drag','Rowing Machine','Rowing','SkiErg','Swimming','Sprint','Yoke Walk','Bear Crawl'])assert.equal(D.defaultDistanceUnit(n),'m',n);
for(const n of ['Running','Treadmill','Cycling','Walking','Hiking','Elliptical Trainer','Stair Machine',null,''])assert.equal(D.defaultDistanceUnit(n),'km',String(n));
assert.equal(D.kmTo(0.04,'m'),40);assert.equal(D.kmTo(5.234,'km'),5.23);
assert.equal(D.toKmFrom(40,'m'),0.04);assert.equal(D.toKmFrom(5.2,'km'),5.2);assert.equal(D.toKmFrom(1234.4,'m'),1.234);
assert.equal(D.fmtDistance(0.025,'m'),'25 m');
// Round trip: typing 25 m stores 0.025 km and shows 25 m again.
assert.equal(D.kmTo(D.toKmFrom(25,'m'),'m'),25);
console.log('PASS distance units: m for lunges, carries, sleds, rowing, swims, sprints; km otherwise; stored in km');

// Kept in the diary (mfdDistanceUnits) so every device sees the same choice; only m / km survive.
const out2=path.join(os.tmpdir(),'mfd-distance-compat.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/adapters/compat';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out2,logLevel:'silent',jsx:'automatic',loader:{'.svg':'text','.css':'empty'}});
const C=require(out2);
const raw={profile:{onboarded:false},sessions:[],routines:[],folders:[],meals:[],products:[],weights:[],checkins:[],water:{},chat:[],active:null,mfdSettings:{},mfdDistanceUnits:{'ex:row':'km','ex:bad':'miles',x:5}};
const read=(s)=>C.toDB({state:s,ready:true,user:null},{exercises:[],foods:[]});
let db=read(raw);
assert.deepEqual(db.distanceUnits,{'ex:row':'km'},'unknown units dropped');
assert.deepEqual(read({...raw,mfdDistanceUnits:undefined}).distanceUnits,{},'older diaries: none');
db.distanceUnits={'ex:row':'km','ex:lunge':'km'};
let saved=JSON.parse(JSON.stringify(C.fromDB(db,raw,new Set(['distanceUnits']))));
assert.deepEqual(saved.mfdDistanceUnits,{'ex:row':'km','ex:lunge':'km'},'saved');
assert.deepEqual(read(saved).distanceUnits,{'ex:row':'km','ex:lunge':'km'},'read back');
saved=C.fromDB(db,raw,new Set(['profile']));
assert.deepEqual(saved.mfdDistanceUnits,raw.mfdDistanceUnits,'untouched when another part changes');
assert.equal(Object.keys(C.distanceUnitsIn(Object.fromEntries(Array.from({length:900},(_,i)=>['e'+i,'m'])))).length,500,'capped');
console.log('PASS distance units: kept in the diary (mfdDistanceUnits), only m/km, capped');
