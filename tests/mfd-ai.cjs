// MFD AI: Gemini's answer → cards (out-of-range values dropped, only food up to 7 days ahead, advice gives no cards), the model
// pick from the key's list, and "Add" / Undo for every card on an example diary (estimate vs saved food, water,
// weight, workout, routine with a new folder, start a routine), plus the CSP that lets the app reach Gemini.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os'),fs=require('fs');
const out=path.join(os.tmpdir(),'mfd-ai-test.cjs');
esbuild.buildSync({stdin:{contents:`export {parseAnswer,systemPrompt,RESPONSE_SCHEMA,cardSummary,addDays} from './frontend/domain/mfdAi';export {pickFlash,flashOrder,maskedKey,saveGeminiKey,geminiErrorText,geminiErrorDetail,geminiKey,geminiJson,alternate,jsonIn} from './frontend/lib/gemini';export {applyCard,resolveCard,withOwnFood,withEstimate} from './frontend/lib/mfdAiApply';export {loadDishes} from './frontend/lib/indianFoods';export {getDB} from './frontend/data/store';export {nutrientsFor} from './frontend/domain/nutrition';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const ex=(id,name)=>({id,name,primaryMuscle:'Chest',secondaryMuscles:[],equipment:'Barbell',tracking:'weight_reps',source:'mfd',sourceRef:null,mediaUrl:null});
let state={profile:{onboarded:true,name:'Test',sex:'male',height:180,activity:1.55,goal:'Maintain',days:3},sessions:[],meals:[],products:[],weights:[{id:'w1',date:'2026-11-19',kg:72.9}],checkins:[],water:{},active:null,folders:[],routines:[],
  mfdExercises:[{...ex('onearm','Cable One Arm Tricep Extension'),entry:{aliases:['Triceps Pushdown (Single Arm, Underhand)'],search_terms:['triceps pushdown','tricep pushdown']}},ex('bench','Bench Press (Barbell)'),ex('pulldown','Lat Pulldown (Cable)'),{...ex('push','Triceps Pushdown'),entry:{aliases:['tricep pushdown','cable pushdown'],search_terms:['triceps pushdown','tris pushdown']}},{...ex('rope','Triceps Rope Pushdown'),entry:{aliases:['rope pushdown'],search_terms:['triceps pushdown']}},ex('latdb','Lateral Raise (Dumbbell)'),ex('latcab','Lateral Raise (Cable)')]},v=0,subs=[];
const bridge={peek:()=>({state,ready:true,version:v,dataVersion:v,user:{id:'synthetic',email:'test@example.invalid'}}),catalogue:()=>({foods:[],exercises:[]}),subscribe:f=>{subs.push(f);return()=>{}},set:next=>{state=next;v++;subs.forEach(f=>f())}};
global.document={getElementById:()=>({contentWindow:{MFDBridge:bridge}})};global.window={addEventListener(){}};
const M=require(out);
const T='2026-11-24';

// Parsing.
let p=M.parseAnswer({reply:'My estimate. Look right?',items:[{kind:'food',meal:'breakfast',foods:[{name:'Eggs, boiled',qty:2,unit:'large',grams_per_unit:50,kcal_per_unit:77.5,protein_per_unit:6.3,carbs_per_unit:0.6,fat_per_unit:5.3},{name:'',qty:1,unit:'x',grams_per_unit:1,kcal_per_unit:1},{name:'Huge',qty:1,unit:'x',grams_per_unit:1,kcal_per_unit:99999}]},
  {kind:'water',ml:500},{kind:'weight',kg:72.4},{kind:'weight',kg:5},{kind:'food',day_offset:3,meal:'lunch',foods:[{name:'Rice',qty:150,unit:'g',grams_per_unit:1,kcal_per_unit:1.3}]},{kind:'checkin',sleep_hours:7.3,energy_1to5:4,soreness_1to5:9},{kind:'measurements',waist_cm:81},{kind:'nonsense'}]},T);
assert.equal(p.cards.length,6,'bad food lines, a 5 kg weight and unknown kinds are dropped');
assert.deepEqual(p.cards[0].lines.map(l=>l.name),['Eggs, boiled'],'empty name and 99999 kcal dropped');
assert.equal(p.cards[0].meal,'breakfast');assert.equal(p.cards[0].lines[0].source,'estimate');
assert.equal(p.cards[3].day,M.addDays(T,3),'food can be planned ahead');assert.equal(p.cards[3].kind,'food');
assert.deepEqual(p.cards[4],{kind:'checkin',day:T,sleep:7.5,energy:4,soreness:undefined},'sleep in half hours; soreness 9 dropped');
assert.deepEqual(p.cards[5].values,{waist:81});
// Only food goes ahead, at most 7 days; anything else in the future (or food further ahead) becomes today.
{const f=M.parseAnswer({items:[{kind:'food',day_offset:7,meal:'dinner',foods:[{name:'Rice',qty:1,unit:'g',grams_per_unit:1,kcal_per_unit:1.3}]},{kind:'food',day_offset:8,meal:'dinner',foods:[{name:'Rice',qty:1,unit:'g',grams_per_unit:1,kcal_per_unit:1.3}]},{kind:'weight',day_offset:2,kg:72},{kind:'workout',day_offset:1,title:'Run',exercises:[{name:'Running',sets:[{km:5,seconds:1500}]}]}]},T);
 assert.deepEqual(f.cards.map(c=>c.day),[M.addDays(T,7),T,T,T]);}
p=M.parseAnswer({reply:'I only log. For trends and advice, ask ChatGPT or Claude.',items:[]},T);assert.equal(p.cards.length,0);
p=M.parseAnswer({reply:'Updated.',replaces_previous:true,items:[{kind:'food',day_offset:-1,foods:[{name:'Toast',qty:1,unit:'slice',grams_per_unit:30,kcal_per_unit:80}]}]},T);
assert.equal(p.replaces,true);assert.equal(p.cards[0].day,'2026-11-23','yesterday');assert.equal(p.cards[0].meal,'snacks','no meal → snacks');
p=M.parseAnswer({reply:'',items:[{kind:'workout',title:'Push',minutes:55,exercises:[{name:'Bench Press (Barbell)',sets:[{reps:8,kg:60},{reps:8,kg:60},{reps:0}]},{name:'Nothing',sets:[]}]},{kind:'routine',routine_name:'Push A',folder:'PPL',drafted:true,exercises:[{name:'Mystery Move',sets:[{reps:10}]},{name:'Bench Press (Barbell)',sets:[{reps:8}]}]},{kind:'start_routine',routine_name:'push a'}]},T);
assert.equal(p.reply,'Look right?');assert.equal(p.cards[0].exercises.length,1);assert.equal(p.cards[0].exercises[0].sets.length,2,'reps 0 dropped');
assert.equal(p.cards[1].suggested,true);assert.equal(p.cards[2].kind,'start');
assert.deepEqual(M.parseAnswer({reply:'',items:[{kind:'workout',title:'Running',minutes:28,exercises:[{name:'Running',sets:[{km:5}]}]}]},T).cards[0].exercises[0].sets,[{reps:undefined,kg:undefined,seconds:1680,km:5}],'run time copied to the set');
assert.match(M.cardSummary(p.cards[0]),/Bench Press \(Barbell\) 8x60kg,8x60kg/);
assert.match(M.systemPrompt({today:T,weekday:'Tuesday',time:'08:10',weightUnit:'lb',lengthUnit:'in'}),/uses lb for weight and in for body measurements/);
assert.deepEqual(M.RESPONSE_SCHEMA.properties.items.items.anyOf.map(x=>x.properties.kind.enum[0]),['food','water','weight','measurements','checkin','workout','routine','start_routine']);assert.ok(M.RESPONSE_SCHEMA.properties.items.items.anyOf[6].required.includes('exercises'),'a routine must have exercises');assert.equal(M.RESPONSE_SCHEMA.type,'object','standard JSON Schema (lowercase)');assert.ok(!JSON.stringify(M.RESPONSE_SCHEMA).match(/"[A-Z]+"/),'no OpenAPI-style uppercase types');

// Model pick and key display.
assert.equal(M.pickFlash(['models/gemini-2.0-flash','models/gemini-2.5-flash','models/gemini-2.5-flash-lite','models/gemini-3.0-flash-preview','models/gemini-2.5-pro','models/gemini-3-flash']),'gemini-2.5-flash','stable 2.5 Flash first');
assert.deepEqual(M.flashOrder(['models/gemini-2.0-flash','models/gemini-2.5-flash','models/gemini-2.5-flash-lite','models/gemini-3-flash','models/gemini-2.5-pro','models/gemini-flash-latest']),['gemini-2.5-flash','gemini-2.0-flash','gemini-3-flash']);
assert.equal(M.pickFlash(['models/gemini-3-flash','models/gemini-2.0-flash']),'gemini-2.0-flash','oldest (least busy) when 2.5 is missing');
assert.equal(M.pickFlash(['models/gemini-2.5-pro']),null);
assert.equal(M.maskedKey('AIzaSyABCDEFGHIJKLMNOPQRSTUVWQx4'),'AIza••••••••Qx4');

// Keys: new "AQ." keys (with dots) are accepted and checked with Google in the header, never the URL; junk is refused before any call.
(async()=>{
const store={};global.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}};
const calls=[];global.fetch=async(u,o)=>{calls.push({u,o});return {ok:true,status:200,json:async()=>({models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']},{name:'models/gemini-3-flash',supportedGenerationMethods:['generateContent']}]})}};
await M.saveGeminiKey('  AQ.FakeExampleKeyForTestsOnly0000000_test-key  ');
assert.equal(calls.length,1);assert.equal(calls[0].o.headers['x-goog-api-key'],'AQ.FakeExampleKeyForTestsOnly0000000_test-key');assert.ok(!calls[0].u.includes('AQ.'),'key not in the URL');
assert.equal(M.geminiKey(),'AQ.FakeExampleKeyForTestsOnly0000000_test-key');assert.equal(store['mfd-ai-gemini-model'],'gemini-2.5-flash');assert.equal(store['mfd-ai-gemini-models'],JSON.stringify(['gemini-2.5-flash','gemini-3-flash']));
await assert.rejects(M.saveGeminiKey('my key is secret!'),e=>e.kind==='format');assert.equal(calls.length,1,'no call for junk');
global.fetch=async()=>({ok:false,status:401,json:async()=>({error:{details:[{reason:'ACCESS_TOKEN_TYPE_UNSUPPORTED'}]}})});
await assert.rejects(M.saveGeminiKey('AQ.FakeExampleKeyForTestsOnly0000000'),e=>e.kind==='keytype'&&/limit it to the Gemini API/.test(M.geminiErrorText(e)));
// Busy (503): one retry on the same model, then the next Flash model; a 400 (schema refused) → asked again without it; fenced JSON read.
const seen=[];global.fetch=async(u,o)=>{const b=JSON.parse(o.body);seen.push({m:u.split('/models/')[1].split(':')[0],schema:!!b.generationConfig.responseJsonSchema});assert.equal(b.generationConfig.thinkingConfig.thinkingBudget,0);assert.equal(b.generationConfig.responseSchema,undefined);
  if(seen.length<=2)return {ok:false,status:503,json:async()=>({error:{message:'This model is currently experiencing high demand.'}})};
  if(seen.length===3)return {ok:false,status:400,json:async()=>({error:{message:'Unknown name "responseSchema"'}})};
  return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'```json\n{"reply":"Hi","items":[]}\n```'}]}}]})}};
const ans=await M.geminiJson({system:'s',schema:{type:'OBJECT'},turns:[{role:'model',text:'x'},{role:'user',text:'a'},{role:'user',text:'b'}]});
assert.deepEqual(ans,{reply:'Hi',items:[]});
assert.deepEqual(seen,[{m:'gemini-2.5-flash',schema:true},{m:'gemini-2.5-flash',schema:true},{m:'gemini-3-flash',schema:true},{m:'gemini-3-flash',schema:false}]);
// Photos: every photo goes as its own inline part after the text, in order; two messages in a row join text and photos;
// a message with photos and no text still counts.
{const bodies=[];global.fetch=async(u,o)=>{bodies.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'{"reply":"Look right?","items":[]}'}]}}]})}};
 const im=(d)=>({mime:'image/jpeg',data:d});
 await M.geminiJson({system:'s',schema:{type:'OBJECT'},turns:[{role:'user',text:'lunch',images:[im('AAA'),im('BBB')]},{role:'user',text:'and dessert',images:[im('CCC')]}]});
 const parts=bodies[0].contents[0].parts;
 assert.equal(bodies[0].contents.length,1);assert.equal(parts[0].text,'lunch\nand dessert');
 assert.deepEqual(parts.slice(1).map(p=>p.inline_data.data),['AAA','BBB','CCC']);assert.equal(parts[1].inline_data.mime_type,'image/jpeg');
 assert.deepEqual(M.alternate([{role:'user',text:'',images:[im('X')]}]).length,1,'photos without text count');
 assert.deepEqual(M.alternate([{role:'user',text:' '}]),[],'nothing at all is dropped');}
assert.equal(store['mfd-ai-gemini-model'],'gemini-2.5-flash','a busy spike does not change the chosen model');
global.fetch=async()=>({ok:false,status:503,json:async()=>({error:{message:'high demand'}})});
await assert.rejects(M.geminiJson({system:'s',schema:{},turns:[{role:'user',text:'a'}]}),e=>e.kind==='busy'&&/very busy/.test(M.geminiErrorText(e))&&M.geminiErrorDetail(e)==='');
assert.deepEqual(M.alternate([{role:'model',text:'x'},{role:'user',text:'a'},{role:'user',text:'b'},{role:'model',text:''}]),[{role:'user',text:'a\nb'}]);
global.fetch=async()=>({ok:false,status:502,json:async()=>({error:{message:'Internal error for key AQ.Ab8secret123'}})});
await assert.rejects(M.geminiJson({system:'s',schema:{},turns:[{role:'user',text:'a'}]}),e=>{const d=M.geminiErrorDetail(e);assert.equal(d,'502 · Internal error for key …');return true});
// Free daily allowance per model (429): that model is skipped for the rest of the day, the next one answers.
store['mfd-ai-gemini-models']=JSON.stringify(['gemini-2.5-flash','gemini-3.5-flash','gemini-3.6-flash']);store['mfd-ai-gemini-model']='gemini-2.5-flash';delete store['mfd-ai-gemini-used-up'];
const hits=[];global.fetch=async(u)=>{const m=u.split('/models/')[1].split(':')[0];hits.push(m);
  if(m==='gemini-2.5-flash')return {ok:false,status:429,json:async()=>({error:{message:'quota',details:[{violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]}]}})};
  return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'{"reply":"ok","items":[]}'}]}}]})}};
await M.geminiJson({system:'s',schema:{},turns:[{role:'user',text:'a'}]});await M.geminiJson({system:'s',schema:{},turns:[{role:'user',text:'b'}]});
assert.deepEqual(hits,['gemini-2.5-flash','gemini-3.5-flash','gemini-3.5-flash'],'used-up model skipped on the next message');
global.fetch=async()=>({ok:false,status:429,json:async()=>({error:{message:'quota'}})});
await assert.rejects(M.geminiJson({system:'s',schema:{},turns:[{role:'user',text:'c'}]}),e=>e.kind==='quota'&&/reset tomorrow/.test(M.geminiErrorText(e)));
global.fetch=undefined;
console.log('PASS MFD AI keys: AQ. keys, header only, clear errors, busy and used-up models (retry, next Flash, skipped for the day), 400 schema, fenced JSON, alternating turns, no key in error details');
})().catch(e=>{console.error(e);process.exit(1)});

// Add and Undo on the example diary.
const food=M.resolveCard(M.parseAnswer({reply:'',items:[{kind:'food',meal:'breakfast',foods:[{name:'Eggs, boiled',qty:2,unit:'large',grams_per_unit:50,kcal_per_unit:77.5,protein_per_unit:6.3,carbs_per_unit:0.6,fat_per_unit:5.3},{name:'Rice',qty:150,unit:'g',grams_per_unit:1,kcal_per_unit:1.3}]}]},T).cards[0]);
let a=M.applyCard(food);let d=M.getDB();
assert.equal(d.diary.length,2);
const kcal=d.diary.map(e=>Math.round(M.nutrientsFor(e.food,e.amount,e.unit).kcal));assert.deepEqual(kcal,[155,195],'estimates keep their numbers (servings and grams)');
assert.equal(d.diary[0].meal,'breakfast');assert.equal(d.diary[0].addedBy,undefined,'the person added it, not an assistant');
// The same food again now matches the saved (eaten) one.
const again=M.resolveCard(M.parseAnswer({reply:'',items:[{kind:'food',foods:[{name:'eggs boiled',qty:3,unit:'large',grams_per_unit:55,kcal_per_unit:90}]}]},T).cards[0]);
assert.equal(again.lines[0].source,'mine');assert.equal(Math.round(again.lines[0].kcal),78,'saved food numbers win over a new estimate');
// Several of the person's own foods fit ("oats"): offered to pick from, the estimate kept until one is picked.
const oats=['Rolled oats','Overnight oats'].map(name=>M.applyCard(M.resolveCard({kind:'food',day:T,meal:'breakfast',lines:[{name,qty:1,unit:'bowl',grams:60,kcal:name==='Rolled oats'?228:300,p:8,c:40,f:5,source:'estimate'}]})));
const ask=M.resolveCard(M.parseAnswer({reply:'',items:[{kind:'food',meal:'breakfast',foods:[{name:'Oats',qty:2,unit:'bowl',grams_per_unit:50,kcal_per_unit:190}]}]},T).cards[0]).lines[0];
assert.equal(ask.source,'estimate');assert.deepEqual(ask.options.map(f=>f.name).sort(),['Overnight oats','Rolled oats']);
const picked=M.withOwnFood(ask,ask.options.find(f=>f.name==='Overnight oats'));
assert.deepEqual([picked.name,picked.source,picked.qty,Math.round(picked.kcal)],['Overnight oats','mine',2,300],'its own numbers per serving (a bowl), same amount');
const back=M.withEstimate({...picked,qty:3});assert.deepEqual([back.name,back.source,back.qty,back.kcal,back.options.length],['Oats','estimate',3,190,2],'back to the estimate, amount kept');
oats.forEach(o=>o.undo());
a.undo();assert.equal(M.getDB().diary.length,0,'Undo removes both');

a=M.applyCard({kind:'water',day:T,ml:500});assert.equal(M.getDB().water[T],500);M.applyCard({kind:'water',day:T,ml:250});a.undo();assert.equal(M.getDB().water[T],250);

const wc=M.resolveCard({kind:'weight',day:T,kg:72.4});assert.equal(wc.lastKg,72.9);
a=M.applyCard(wc);assert.equal(M.getDB().weights.find(w=>w.date===T).kg,72.4);a.undo();assert.equal(M.getDB().weights.some(w=>w.date===T),false);

const wk=M.resolveCard({kind:'workout',day:T,title:'Push',minutes:40,exercises:[{name:'bench press barbell',sets:[{reps:8,kg:60},{reps:8,kg:60}]},{name:'Mystery Move',sets:[{reps:10}]}]});
assert.equal(wk.exercises[0].exerciseId,'bench');
assert.equal(M.resolveCard({kind:'workout',day:T,title:'x',exercises:[{name:'Triceps Pushdown (Cable)',sets:[{reps:12}]}]}).exercises[0].exerciseId,'push','name without the equipment in brackets (the exercise named so beats one that only lists it as a search word)');
assert.equal(M.resolveCard({kind:'workout',day:T,title:'x',exercises:[{name:'Triceps Pushdown',sets:[{reps:12}]}]}).exercises[0].exerciseId,'push');
assert.equal(M.resolveCard({kind:'workout',day:T,title:'x',exercises:[{name:'cable pushdown',sets:[{reps:12}]}]}).exercises[0].exerciseId,'push','other names from the catalogue');
assert.equal(M.resolveCard({kind:'workout',day:T,title:'x',exercises:[{name:'Lateral Raise (Cable)',sets:[{reps:12}]}]}).exercises[0].exerciseId,'latcab','same equipment preferred');assert.equal(wk.exercises[1].isNew,true);
a=M.applyCard(wk);let w=M.getDB().workouts.at(-1);
assert.equal(w.exercises.length,1,'unknown exercise left out');assert.ok(w.exercises[0].sets.every(s=>s.done&&s.reps===8&&s.weightKg===60));assert.equal(Math.round((w.endedAt-w.startedAt)/60000),40);
a.undo();assert.equal(M.getDB().workouts.length,0);
assert.throws(()=>M.applyCard(M.resolveCard({kind:'workout',day:T,title:'X',exercises:[{name:'Mystery Move',sets:[{reps:1}]}]})),/catalogue/);

const rt=M.resolveCard({kind:'routine',name:'Pull A',folder:'PPL',exercises:[{name:'Lat Pulldown (Cable)',sets:[{reps:10},{reps:10}]}]});
a=M.applyCard(rt);d=M.getDB();assert.equal(d.folders.length,1);assert.equal(d.routines[0].folderId,d.folders[0].id);assert.ok(d.routines[0].exercises[0].sets.every(s=>!s.done));
const st=M.resolveCard({kind:'start',name:'pull a'});assert.equal(st.routineId,d.routines[0].id);assert.equal(st.exercises,1);
const sa=M.applyCard(st);assert.equal(M.getDB().active.title,'Pull A');
assert.throws(()=>M.applyCard(st),/already running/);
sa.undo();assert.equal(M.getDB().active,null);
a.undo();d=M.getDB();assert.equal(d.routines.length,0);assert.equal(d.folders.length,0,'a folder made for it goes too');
assert.equal(M.resolveCard({kind:'start',name:'leg day'}).routineId,null);

// The app may call Gemini (CSP), nothing else new.
for(const f of ['public/index.html','hosting/worker/mfd.ts'])assert.match(fs.readFileSync(f,'utf8'),/connect-src 'self' https:\/\/world\.openfoodfacts\.org https:\/\/generativelanguage\.googleapis\.com;/,f);
console.log('PASS MFD AI: answer parsing and limits, model pick, add + undo for food (estimate and saved), water, weight, workout, routine with folder, start routine; CSP allows Gemini');
// Indian dishes (Katori) when no own food fits: the dish's own unit weighs what Katori says ("2 rotis" = 2 × 40 g,
// like food search); another unit (a bowl) keeps Gemini's weight; values per gram from Katori.
(async()=>{const k=JSON.parse(require('fs').readFileSync('public/data/katori.json','utf8'));const prev=global.fetch;
 global.fetch=async()=>({ok:true,json:async()=>k});await M.loadDishes();global.fetch=prev;
 const roti=k.dishes.find(d=>d.slug==='roti').versions.home,dal=k.dishes.find(d=>d.slug==='dal-makhani').versions.home;
 const c=M.resolveCard(M.parseAnswer({reply:'',items:[{kind:'food',meal:'lunch',foods:[{name:'Rotis',qty:2,unit:'roti',grams_per_unit:35,kcal_per_unit:100},{name:'Dal makhani',qty:1,unit:'bowl',grams_per_unit:250,kcal_per_unit:300},{name:'Mystery curry',qty:1,unit:'bowl',grams_per_unit:200,kcal_per_unit:250}]}]},T).cards[0]);
 const [r,d,m]=c.lines;
 assert.deepEqual([r.name,r.source,r.qty,r.grams,Math.round(r.kcal)],['Roti','katori',2,roti.unitGrams,Math.round(roti.kcal100*roti.unitGrams/100)],'roti: Katori unit and values');
 assert.deepEqual([d.name,d.source,d.grams,Math.round(d.kcal)],['Dal makhani','katori',250,Math.round(dal.kcal100*2.5)],'a bowl keeps its weight, Katori values');
 assert.deepEqual([m.source,m.kcal],['estimate',250],'unknown dish stays an estimate');
 const add=M.applyCard(c);const e=M.getDB().diary.find(x=>x.food.name==='Roti');assert.equal(e.food.id,'katori:roti:home');assert.equal(Math.round(M.nutrientsFor(e.food,e.amount,e.unit).kcal),Math.round(roti.kcal100*roti.unitGrams*2/100));add.undo();console.log('PASS MFD AI Indian dishes: the dish\'s own unit weighs what Katori says, other units keep their weight, unknown dishes stay estimates');})().catch(e=>{console.error(e);process.exit(1)});
