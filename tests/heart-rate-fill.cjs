// Workout heart rate with gaps (e.g. another app took the watch's sensor halfway): the stretches the MFD watch missed
// are filled from Health Connect readings, nothing the watch measured changes, and the screens say how many minutes
// have heart rate. The filled seconds survive saving.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-heart-rate-fill.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/domain/heartRate';export {toDB,fromDB} from './frontend/adapters/compat';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent',jsx:'automatic',loader:{'.svg':'text','.css':'empty'}});
global.window={addEventListener(){}};
const H=require(out);

// A 40-minute workout: the watch measured the first 15 minutes only (60 steps of 15 s), then silence.
const dur=40*60, watch=H.heartSeries({interval:15,bpm:[...Array(60).fill(120),...Array(100).fill(0)]},'watch');
assert.equal(H.heartCoverageSec(watch,dur),15*60,'15 of 40 minutes');
// Health Connect: a reading every 30 s for the whole workout (110 bpm), plus junk.
const samples=[...Array.from({length:80},(_,i)=>[i*30+5,110]),[-5,100],[dur+10,100],[600,300],'x',[700]];
const f=H.fillFromSamples(watch,samples,dur);
assert.ok(f,'filled');
assert.equal(f.series.source,'watch','still the watch series');
assert.deepEqual(f.series.bpm.slice(0,60),Array(60).fill(120),'watch readings unchanged');
assert.ok(f.series.bpm.slice(60).every((b,i)=>b===0||b===110),'only gaps filled');
assert.ok(H.heartCoverageSec(f.series,dur)>=dur-30,'about the whole workout now');
assert.equal(f.addedSec,H.heartCoverageSec(f.series,dur)-15*60);
assert.equal(f.series.max,120);assert.ok(f.series.avg>110&&f.series.avg<120,'average recomputed');
// A series shorter than the workout (the watch stopped early) is lengthened.
const short=H.heartSeries({interval:15,bpm:Array(40).fill(130)},'watch');
const g=H.fillFromSamples(short,samples,dur);
assert.equal(g.series.bpm.length,Math.floor(dur/15)+1);assert.deepEqual(g.series.bpm.slice(0,40),Array(40).fill(130));
// Nothing worth adding (under a minute, or no readings in the gaps): null.
assert.equal(H.fillFromSamples(watch,[[35*60,100]],dur),null,'one lone reading, far from the watch\'s'); // (one 5 min after would be joined to them by a line, as drawn)
assert.equal(H.fillFromSamples(watch,[[60,100],[90,100]],dur),null,'readings only where the watch measured');
assert.equal(H.fillFromSamples(watch,'nope',dur),null);
// Saved and read back with the workout.
const raw={profile:{onboarded:false},sessions:[],routines:[],folders:[],meals:[],products:[],weights:[],checkins:[],water:{},chat:[],active:null,mfdSettings:{}};
const read=(s)=>H.toDB({state:s,ready:true,user:null},{exercises:[],foods:[]});
const db=read(raw);
db.workouts=[{id:'w1',title:'Upper',routineId:null,startedAt:Date.UTC(2026,11,1,7),endedAt:Date.UTC(2026,11,1,7,40),exercises:[],heartRate:f.series,heartRateFilledSec:f.addedSec}];
const saved=JSON.parse(JSON.stringify(H.fromDB(db,raw,new Set(['workouts']))));
assert.equal(saved.sessions[0].heartRateFilledSec,f.addedSec,'stored with the workout');
assert.equal(read(saved).workouts[0].heartRateFilledSec,f.addedSec,'read back');
db.workouts[0].heartRateFilledSec=undefined;
assert.equal(read(JSON.parse(JSON.stringify(H.fromDB(db,saved,new Set(['workouts']))))).workouts[0].heartRateFilledSec,undefined,'cleared');
console.log('PASS heart-rate gaps: filled from Health Connect only where the watch missed, coverage in minutes, kept when saved');
