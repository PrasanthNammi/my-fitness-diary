// MFD AI photo estimates: sizes to tap (½ plate, 1 katori …) and grams, keeping the food's values per gram.
const assert=require('assert/strict'),esbuild=require('esbuild'),path=require('path'),os=require('os');
const out=path.join(os.tmpdir(),'mfd-ai-sizes-test.cjs');
esbuild.buildSync({stdin:{contents:`export {sizeOptions,resize,HOUSEHOLD} from './frontend/domain/mfdAi';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:out,logLevel:'silent'});
const M=require(out);
const rice={name:'Veg biryani',qty:1,unit:'plate',grams:350,kcal:560,p:14,c:84,f:18,source:'estimate'};
const o=M.sizeOptions(rice);
assert.deepEqual(o.map(x=>x.label),['½ plate','1 plate','1½ plates','2 plates','1 katori','1 bowl']);
assert.equal(o[0].grams*o[0].qty,175,'½ plate = half of the estimated plate');
// A katori of it: 150 g with the same kcal per gram (560/350 = 1.6 kcal/g → 240 kcal).
const k=M.resize(rice,'katori',150,1);assert.deepEqual([k.unit,k.grams,k.qty,k.kcal,k.p],['katori',150,1,240,6]);
// Grams typed: 200 g → per gram, 200 of them.
const g=M.resize(rice,'g',1,200);assert.equal(Math.round(g.qty*g.kcal),320);
// Back to ½ plate from grams: the plate's own weight is lost, the household plate (300 g) is used — fine, the person picked it.
assert.deepEqual(M.sizeOptions(g).map(x=>x.label),['1 katori','1 bowl','1 plate']);
// Countable foods: only their own unit, no bowls.
const roti={name:'Roti',qty:2,unit:'roti',grams:40,kcal:120,p:3,c:18,f:4,source:'katori'};
assert.deepEqual(M.sizeOptions(roti).map(x=>x.label),['½ roti','1 roti','1½ rotis','2 rotis']);
console.log('PASS MFD AI sizes: ½ / 1 / 1½ / 2 of the unit, katori and bowl for bowl foods, grams; values follow the grams');
