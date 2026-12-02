// Runs, walks and rides (domain/cardio.ts): splits from speed, the diary workout made from a Health Connect activity,
// the run summary however a run was logged, and which activities are still offered.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-cardio-test.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/domain/cardio';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const C=require(out);

// Pace.
assert.equal(C.pace(12),'5:00');assert.equal(C.pace(5.3),'11:19');assert.equal(C.pace(0),'–');assert.equal(C.pace(null),'–');

// Splits: 10 km/h for 30 min = 5 km, a split every 6 minutes; a reading every 5 s (a watch workout).
const steady=Array.from({length:361},(_,i)=>[i*5,10]);
assert.deepEqual(C.splitsFromSpeed(steady,1800),[[1,360],[1,360],[1,360],[1,360],[1,360]]);
assert.equal(C.movingSec(steady,1800),1800);
// Faster second half: the later kilometres are quicker; a part kilometre at the end.
const two=Array.from({length:241},(_,i)=>[i*5,i<120?8:12]);
const sp=C.splitsFromSpeed(two,1200);assert.equal(sp.length,4);assert.ok(sp[3][0]<1&&sp[3][0]>0,'last part');assert.ok(sp[2][1]<sp[0][1],'faster later');
assert.equal(Math.round(sp.reduce((n,[k])=>n+k,0)*100)/100,3.33);
// A 5-minute pause (no readings) counts neither time nor distance: same splits, 5 minutes less moving time.
const paused=steady.map(([t,v])=>[t<900?t:t+300,v]);
assert.deepEqual(C.splitsFromSpeed(paused,2100),[[1,360],[1,360],[1,360],[1,360],[0.99,355]],'the 5 s before the pause are lost, nothing more');assert.equal(C.movingSec(paused,2100),1795);
// Too sparse (a reading a minute, like an auto-detected walk) or too short: no splits, no moving time.
assert.equal(C.splitsFromSpeed(Array.from({length:30},(_,i)=>[i*60,10]),1800),null);assert.equal(C.movingSec(Array.from({length:30},(_,i)=>[i*60,10]),1800),null);
assert.equal(C.splitsFromSpeed([[0,10],[5,10]],10),null);
console.log('PASS cardio splits: per km from speed readings on the moving clock (pauses left out), last part, none when sparse or under half a km');

// A found run becomes one Running exercise with distance and time, its heart rate and its details.
const T0=1_764_000_000_000;
const run={id:'hc-1',kind:'running',title:null,app:'Samsung Health',start:T0,end:T0+1800_000,km:5.02,kcal:388,avgKmh:null,maxKmh:12.4,vo2max:45.6,steps:5980,
 speed:steady,heart:Array.from({length:1800},(_,i)=>[i,120+i%40])};
const w=C.workoutFromActivity(run,'running','w1','s1');
assert.equal(w.title,'Running');assert.equal(w.exercises[0].exerciseId,'running');assert.equal(w.exercises[0].tracking,'distance_time');
assert.deepEqual([w.exercises[0].sets[0].distanceKm,w.exercises[0].sets[0].timeSec,w.exercises[0].sets[0].done],[5.02,1800,true]);assert.equal(w.cardio.movingSec,1800);
assert.equal(w.heartRate.interval,15);assert.equal(w.heartRate.source,'health');assert.equal(w.cardio.healthId,'hc-1');
assert.equal(Math.round(w.cardio.avgKmh*100)/100,10.04,'average from distance and moving time');assert.equal(w.cardio.splits.length,5);
assert.equal(C.workoutFromActivity({...run,kind:'cycling'},'cycling','w2','s2').cardio.splits,null,'rides: speed, no splits');
console.log('PASS cardio workout: one distance-and-time exercise, heart rate in 15 s steps, details kept');

// Run summary however it was logged.
const s=C.runSummary(w);assert.deepEqual([s.ride,s.km,s.sec,s.app],[false,5.02,1800,'Samsung Health']);
const chat={startedAt:T0,endedAt:T0+2400_000,exercises:[{exerciseId:'running',tracking:'distance_time',sets:[{done:true,distanceKm:3,timeSec:900},{done:true,distanceKm:2,timeSec:600},{done:false,distanceKm:9,timeSec:1}]}]};
const cs=C.runSummary(chat);assert.deepEqual([cs.ride,cs.km,cs.sec,cs.kmh,cs.app],[false,5,1500,12,null],'ChatGPT/typed run: from its ticked sets');
assert.equal(C.runSummary({...chat,exercises:[{exerciseId:'cycling',tracking:'distance_time',sets:[{done:true,distanceKm:10,timeSec:1200}]}]}).ride,true);
assert.equal(C.runSummary({...chat,exercises:[...chat.exercises,{exerciseId:'bench',tracking:'weight_reps',sets:[{done:true,weightKg:60,reps:8}]}]}),null,'a gym workout with a run in it stays a gym workout');
assert.equal(C.runSummary({...chat,exercises:[{exerciseId:'running',tracking:'distance_time',sets:[{done:true,distanceKm:null,timeSec:600}]}]}),null,'no distance');
console.log('PASS run summary: Samsung details, or distance and time summed from the sets (ChatGPT, MFD AI, by hand), rides as speed');

// Offered only when not already in the diary.
const walk={...run,id:'hc-2',kind:'walking',start:T0+86400_000,end:T0+86400_000+1800_000};
assert.deepEqual(C.newActivities([{...walk,end:walk.start+29*60_000}],[],[]),[],'walks under 30 minutes are not offered');
assert.deepEqual(C.newActivities([run,walk],[],[]).map(a=>a.id),['hc-2','hc-1'],'newest first');
assert.deepEqual(C.newActivities([run,walk],[w],[]).map(a=>a.id),['hc-2'],'added already');
assert.deepEqual(C.newActivities([run,walk],[],['hc-2']).map(a=>a.id),['hc-1'],'skipped');
const noon={startedAt:new Date(T0).setHours(12,0,0,0),endedAt:new Date(T0).setHours(12,30,0,0),exercises:[{exerciseId:'running',tracking:'distance_time',sets:[]}]};
assert.deepEqual(C.newActivities([run],[noon],[]).map(a=>a.id),[],'a run logged by ChatGPT that day (at noon) counts as already there');
assert.deepEqual(C.newActivities([run],[{...noon,exercises:[{exerciseId:'bench',tracking:'weight_reps',sets:[]}]}],[]).map(a=>a.id),['hc-1'],'a gym workout that day does not');
console.log('PASS found activities: walks from 30 minutes; added, skipped and already-logged ones (same day, same exercise) are not offered again');
