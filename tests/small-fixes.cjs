// Small display rules: a workout logged without a duration (ChatGPT / Claude may leave it out) shows none instead of
// "0m"; workouts two apps saved for the same time (Hevy and MFD) are found in the Health Connect check.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-small-fixes-test.cjs');
esbuild.buildSync({stdin:{contents:`export { workoutDuration } from './frontend/lib/format'; export { doubleSaved } from './frontend/domain/healthCheck';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const M=require(out);
const t=Date.UTC(2026,11,1,12);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t}),null);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+30_000}),null);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+42*60_000}),'42m');
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+65*60_000}),'1h 05m');
const min=60_000,s=(a,b,app)=>({start:t+a*min,end:t+b*min,app});
// Hevy 18:00–19:05 and MFD 18:02–19:04: the same gym session twice.
assert.equal(M.doubleSaved([s(0,65,'Hevy'),s(2,64,'MFD')]).length,1);
// Same app twice, or a walk that only touches the session: not doubles.
assert.equal(M.doubleSaved([s(0,65,'MFD'),s(2,64,'MFD')]).length,0);
assert.equal(M.doubleSaved([s(0,65,'Hevy'),s(60,120,'Samsung Health')]).length,0);
assert.equal(M.doubleSaved([]).length,0);
console.log('PASS small fixes: no "0m" for workouts without a duration; Hevy + MFD saving the same workout is found');
