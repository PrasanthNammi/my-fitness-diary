// "Workout in progress" in the Android app (2.3+): what the notification shows for the running workout (name, the
// exercise and set up next, sets done), only for app versions that have it, and the app side: a foreground service
// that shows rests in the same notification and keeps MFD running so watch sets apply at once.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os'),fs=require('fs');
const out=path.join(os.tmpdir(),'mfd-workout-note.cjs');
global.window={addEventListener(){}};global.navigator={userAgent:''};global.location={origin:'https://mfd.example'};
esbuild.buildSync({stdin:{contents:`export {workoutNote} from './frontend/domain/workoutNote';export {newer} from './frontend/lib/appUpdate';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent',jsx:'automatic',loader:{'.svg':'text','.css':'empty','.png':'file','.webp':'file','.woff2':'file','.woff':'file'}});
const W=require(out);
const ex={a:{id:'a',name:'Bench Press'},b:{id:'b',name:'Lat Pulldown'}},byId=(id)=>ex[id];
const set=(done)=>({id:Math.random().toString(),type:'normal',done});
const active={id:'w1',title:'Upper 1',routineId:null,startedAt:1700000000000,timers:{},exercises:[
  {id:'b1',exerciseId:'a',sets:[set(true),set(true),set(false),set(false)]},{id:'b2',exerciseId:'b',sets:[set(false),set(false)]}]};
assert.equal(W.workoutNote(null,byId),null,'no workout: nothing');
assert.deepEqual(W.workoutNote(active,byId,(e)=>'img:'+e.id),{id:'w1',title:'Upper 1',startedAt:1700000000000,exercise:'Bench Press',set:'Set 3 of 4',image:'img:a',done:2,total:6});
active.exercises[0].sets.forEach(s=>s.done=true);
assert.equal(W.workoutNote(active,byId).exercise,'Lat Pulldown');assert.equal(W.workoutNote(active,byId).set,'Set 1 of 2');
active.exercises[1].sets.forEach(s=>s.done=true);
const all=W.workoutNote(active,byId);assert.equal(all.exercise,null);assert.equal(all.set,null);assert.equal(all.done,6);
assert.equal(W.workoutNote({...active,title:''},byId).title,'Workout','untitled');
// Only app 2.3 and later know the message (older ones ignore it anyway).
assert.match(fs.readFileSync('frontend/lib/workoutNotification.ts','utf8'),/WORKOUT_NOTE_FROM = '2\.3\.0'/);assert.ok(W.newer('2.3.0','2.2.0'));assert.ok(!W.newer('2.3.0','2.3.0'));
// The app: a foreground service declared for it, rests drawn in its notification, watch commands wake the page.
const src=(f)=>fs.readFileSync(path.join('android/app/src/main',f),'utf8');
const manifest=src('AndroidManifest.xml'),svc=src('java/site/mfd/app/WorkoutService.kt'),rest=src('java/site/mfd/app/RestTimer.kt'),link=src('java/site/mfd/app/WatchLink.kt'),main=src('java/site/mfd/app/MainActivity.kt');
assert.match(manifest,/android:name="\.WorkoutService"[\s\S]{0,120}foregroundServiceType="specialUse"/);
assert.match(svc,/startForeground\(this, RestTimer\.NOTIFICATION_ID/,'one notification for workout and rests');
assert.match(rest,/if \(WorkoutService\.refresh\(ctx\)\) return/,'a rest during a workout shows in its notification');
assert.match(link,/PARTIAL_WAKE_LOCK[\s\S]{0,120}watchPending/,'the phone stays awake while the page applies a watch set');
assert.match(main,/"workout" -> WorkoutNote\.update/);
// Out of sight the browser freezes the page: the app hands watch commands straight in, and keeps its process important.
assert.match(main,/evaluateJavascript\("window\.mfdWatchApply/,'watch sets handed into a frozen page');
assert.match(main,/setRendererPriorityPolicy\(WebView\.RENDERER_PRIORITY_IMPORTANT, false\)/,'page process not frozen by Android');
assert.match(main,/if \(!WorkoutService\.isRunning\(\)\) web\.onPause\(\)/,'not paused during a workout');
assert.match(link,/MainActivity\.applyWatch\(\)/);
const watchTs=fs.readFileSync('frontend/lib/watch.ts','utf8');
assert.match(watchTs,/mfdWatchApply = \(commands\) =>/);
console.log('PASS workout notification: name, next exercise and set, sets done; foreground service keeps MFD running for watch sets');
