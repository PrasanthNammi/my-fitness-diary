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
