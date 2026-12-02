// The legacy engine's scripts (public/legacy/index.html) are classic scripts sharing one global scope: a let/const/
// class declared twice, or one colliding with a function, stops the later file from loading at all (progress.js
// failed this way from #123 until Dec 2026). Every file must also parse.
const ts=require('typescript'),fs=require('fs'),assert=require('assert/strict');
const order=fs.readFileSync('public/legacy/index.html','utf8').match(/<script src="[^"]+"/g).map(s=>s.slice(13,-1)).filter(f=>!f.startsWith('vendor/'));
const seen=new Map(),clashes=[];
for(const f of order){
 const src=fs.readFileSync('public/legacy/'+f,'utf8'),sf=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 assert.equal(sf.parseDiagnostics.length,0,`${f} does not parse: ${sf.parseDiagnostics[0]?.messageText}`);
 for(const st of sf.statements){let kind=null,names=[];
  if(ts.isVariableStatement(st)){const fl=st.declarationList.flags;kind=fl&ts.NodeFlags.Const?'const':fl&ts.NodeFlags.Let?'let':'var';names=st.declarationList.declarations.filter(d=>ts.isIdentifier(d.name)).map(d=>d.name.text);}
  else if(ts.isFunctionDeclaration(st)&&st.name){kind='function';names=[st.name.text];}
  else if(ts.isClassDeclaration(st)&&st.name){kind='class';names=[st.name.text];}
  for(const n of names){const p=seen.get(n);if(p&&!((p.kind==='var'||p.kind==='function')&&(kind==='var'||kind==='function')))clashes.push(`${n}: ${p.f} (${p.kind}) vs ${f} (${kind})`);if(!p)seen.set(n,{f,kind});}}
}
assert.deepEqual(clashes,[],'top-level names declared twice:\n'+clashes.join('\n'));
console.log(`PASS legacy scripts: ${order.length} files parse and share no top-level let/const/class names`);
