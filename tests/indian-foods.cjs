// Indian dishes (Katori, public/data/katori.json): search by name, other names and family, a dish version as a diary
// food (values per 100 g, its unit as the serving), MFD AI using Katori's values, and the connector's
// search_food_database (Katori + Open Food Facts, faked here: no network).
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os'),fs=require('fs');
const out=path.join(os.tmpdir(),'mfd-indian-foods.cjs');
esbuild.buildSync({stdin:{contents:`export * from './frontend/domain/indianFoods';export {nutrientsFor} from './frontend/domain/nutrition';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const I=require(out),data=JSON.parse(fs.readFileSync('public/data/katori.json','utf8'));

// The data file: credit, every dish with a home version and sane values.
assert.equal(data.credit,'Data: Katori Indian food nutrition dataset, getkatori.com/data (CC BY 4.0)');assert.equal(data.licence,'CC BY 4.0');
assert.equal(data.dishes.length,63);
for(const d of data.dishes){assert.ok(d.versions.home,d.slug);for(const v of Object.values(d.versions)){assert.ok(v.unitGrams>0&&v.unitGrams<=v.servingG+0.01,d.slug);assert.ok(v.kcal100>0&&v.kcal100<700,d.slug);}}
const idli=data.dishes.find(d=>d.slug==='idli');assert.deepEqual([idli.versions.home.unit,idli.versions.home.unitGrams],['idli',50],'"2 medium idli (100 g)" counts per idli');
console.log('PASS katori data: 63 dishes with a home version, single units (2 idli → 1 idli = 50 g), credit and licence kept');

// Search.
const names=q=>I.searchDishes(data,q).map(d=>d.name);
assert.equal(names('chapati')[0],'Roti','other names');assert.equal(names('chole')[0],'Chana masala');assert.equal(names('golgappa')[0],'Pani puri');
assert.ok(names('dal').length>=7&&names('dal').every(n=>/dal/i.test(n)),'a family');assert.equal(names('dal tadka')[0],'Dal tadka','exact name first');
assert.deepEqual(names('x'),[]);assert.deepEqual(names('pizza'),[]);assert.deepEqual(I.searchDishes(null,'dal'),[]);
console.log('PASS dish search: names, other names (chapati, chole, golgappa), families (dal), exact first, nothing for unknown words');

// A version as a diary food.
const bc=data.dishes.find(d=>d.slug==='butter-chicken');
const home=I.dishFood(bc,'home'),rest=I.dishFood(bc,'restaurant');
assert.equal(home.id,'katori:butter-chicken:home');assert.deepEqual(I.parseDishId(rest.id),{slug:'butter-chicken',prep:'restaurant'});assert.equal(I.parseDishId('abc'),null);
assert.deepEqual([home.brand,home.refAmount,home.refUnit,home.servingLabel,home.fibre,home.source],['Katori',100,'g','katori',null,'Katori'],'fibre unknown, not 0');
const two=I.nutrientsFor(rest,2,'serving');assert.equal(Math.round(two.kcal),Math.round(bc.versions.restaurant.kcal100*bc.versions.restaurant.unitGrams/50));
assert.ok(two.kcal>I.nutrientsFor(home,2,'serving').kcal,'restaurant richer than home');
assert.equal(I.firstPrep(bc),'home');
console.log('PASS dish as food: id per dish and kitchen, per 100 g with its unit as the serving, unknown fibre stays unknown');

// Loading the file in the app: a failed load or an error answer isn't remembered; the next try loads the dishes.
(async()=>{
 const o=path.join(os.tmpdir(),'mfd-indian-load.cjs');esbuild.buildSync({entryPoints:['frontend/lib/indianFoods.ts'],bundle:true,platform:'node',format:'cjs',outfile:o,logLevel:'silent'});
 const L=require(o);let n=0;const orig=globalThis.fetch;
 globalThis.fetch=async()=>{n++;if(n===1)throw new Error('offline');if(n===2)return new Response('down',{status:503});return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});};
 assert.equal(await L.loadDishes(),null);assert.equal(await L.loadDishes(),null);
 const d=await L.loadDishes();assert.equal(d.dishes.length,63);assert.equal(await L.loadDishes(),d,'kept once loaded');assert.equal(n,3,'no request after it loaded');
 globalThis.fetch=orig;
 console.log('PASS dish file loading: a failed load and an error answer are tried again; kept once loaded');
})().catch(e=>{console.error(e);process.exit(1)});

// Connector: search_food_database answered by the connector (Katori + Open Food Facts), never the diary RPC.
(async()=>{
 const S=require((()=>{const o=path.join(os.tmpdir(),'mfd-food-search.cjs');esbuild.buildSync({entryPoints:['hosting/worker/foodSearch.ts'],bundle:true,platform:'node',format:'cjs',outfile:o,logLevel:'silent'});return o;})());
 const fakeOff=async(url)=>{assert.match(String(url),/search_terms=oats/);return new Response(JSON.stringify({products:[{code:'123',product_name:'Rolled oats',brands:'Mill, Other',serving_size:'40 g',nutriments:{'energy-kcal_100g':380,proteins_100g:13,carbohydrates_100g:60,fat_100g:7,fiber_100g:'10'}},{product_name:'No values'}]}),{headers:{'Content-Type':'application/json'}});};
 const r=await S.searchFoodDatabase('oats',fakeOff);
 assert.deepEqual(r.packaged_foods.map(p=>[p.name,p.brand,p.barcode,p.per_100g.kcal,p.per_100g.fibre_g,p.per_100g.salt_g]),[['Rolled oats','Mill','123',380,10,null]],'products without values left out; missing values null');
 const d=await S.searchFoodDatabase('dal tadka',async()=>{throw new Error('down');});
 assert.equal(d.indian_dishes[0].name,'Dal tadka');assert.equal(d.indian_dishes[0].versions[0].kitchen,'home');assert.equal(d.indian_dishes[0].versions[0].unit,'katori');
 assert.equal(d.indian_dishes[0].versions[0].per_unit.kcal,Math.round(data.dishes.find(x=>x.slug==='dal-tadka').versions.home.kcal100*1.5));
 assert.match(d.note,/Open Food Facts did not answer/);assert.deepEqual(d.packaged_foods,[]);
 // Through the MCP layer: listed with the nutrition permission; answered without calling the diary.
 const o2=path.join(os.tmpdir(),'mfd-food-search-mcp.cjs');esbuild.buildSync({entryPoints:['hosting/worker/mcp.ts'],bundle:true,platform:'node',format:'cjs',outfile:o2,logLevel:'silent'});
 const {serveMcp}=require(o2);const calls=[];const call=async(op)=>{calls.push(op);return new Response('{}');};
 const post=(body)=>new Request('https://connect.invalid/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-06-18'},body:JSON.stringify({jsonrpc:'2.0',id:1,...body})});
 const list=async(sections)=>(await (await serveMcp(post({method:'tools/list'}),{origin:'https://connect.invalid',writes:false,sections,call})).json()).result.tools.map(t=>t.name);
 assert.ok((await list(['nutrition'])).includes('search_food_database'));assert.ok(!(await list(['workouts'])).includes('search_food_database'));
 const orig=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('no network in tests');};
 const res=await (await serveMcp(post({method:'tools/call',params:{name:'search_food_database',arguments:{query:'roti'}}}),{origin:'https://connect.invalid',writes:false,sections:['nutrition'],call})).json();
 globalThis.fetch=orig;
 assert.equal(JSON.parse(res.result.content[0].text).indian_dishes[0].name,'Roti');assert.deepEqual(calls,[],'the diary is not involved');
 const bad=await (await serveMcp(post({method:'tools/call',params:{name:'search_food_database',arguments:{query:'x'.repeat(81)}}}),{origin:'https://connect.invalid',writes:false,sections:['nutrition'],call})).json();
 assert.match(bad.error.message,/Invalid arguments.query/);
 console.log('PASS search_food_database: Katori versions per unit and per 100 g, Open Food Facts per 100 g (missing values null), works when Open Food Facts is down, nutrition permission only, never touches the diary');
})().catch(e=>{console.error(e);process.exit(1)});
