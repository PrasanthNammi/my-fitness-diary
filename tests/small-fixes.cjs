// Small display rules: a workout logged without a duration (ChatGPT / Claude may leave it out) shows none instead of
// "0m".
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-small-fixes-test.cjs');
esbuild.buildSync({stdin:{contents:`export { workoutDuration } from './frontend/lib/format';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const M=require(out);
const t=Date.UTC(2026,11,1,12);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t}),null);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+30_000}),null);
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+42*60_000}),'42m');
assert.equal(M.workoutDuration({startedAt:t,endedAt:t+65*60_000}),'1h 05m');
console.log('PASS small fixes: no "0m" for workouts without a duration');
