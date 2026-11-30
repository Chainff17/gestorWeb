// Migración de proyecto: ninguna copia antigua se debe cargar o subir sin autorización.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8').replace(/<script src="https:\/\/[^"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true}); const w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}}; w.Chart=class{destroy(){}}; w.XLSX={}; w.confirm=()=>true; w.HTMLCanvasElement.prototype.getContext=()=>({});
const old={clientes:[{id:'c',nombre:'Anterior',saldo:42,comision:2}],recibos:[],transferencias:[],finanzas:[]};
const oldKey='gestor_cloud_mismo-id'; w.localStorage.setItem(oldKey,JSON.stringify(old)); w.localStorage.setItem('gestor_auth','sesión anterior conservada');
let snapshot=null, writes=0;
const session={user:{id:'mismo-id',email:'test@example.invalid',user_metadata:{username:'Nueva'}}};
w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:table=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='gestor_preferencias'?null:snapshot,error:null}),insert:async()=>({error:null}),upsert:async()=>({error:null})};return q},rpc:async(_,args)=>{writes++; if((snapshot?snapshot.revision:null)!==args.p_revision)return {data:{ok:false},error:null};snapshot={payload:args.p_payload,revision:(snapshot?snapshot.revision:0)+1};return {data:{ok:true,revision:snapshot.revision},error:null}},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
(async()=>{
 await new Promise(r=>setTimeout(r,120));
 assert.equal(writes,0); assert.equal(snapshot,null); assert.equal(w.localStorage.getItem(oldKey),JSON.stringify(old)); assert.equal(w.localStorage.getItem('gestor_auth'),'sesión anterior conservada');
 d.querySelector('#dropdownMenu [data-section="bd"]').click(); d.getElementById('btnVerCopiasLocales').click();
 const b=d.querySelectorAll('#listaCopiasLocales button'); assert.equal(b.length,2); b[1].click();
 assert(d.getElementById('detalleRespaldo').textContent.includes('No se puede verificar')); assert(d.getElementById('detalleRespaldo').textContent.includes('Clientes: 1'));
 w.confirm=()=>false; d.getElementById('confirmarRespaldo').click(); assert.equal(writes,0); assert.equal(snapshot,null);
 // Una copia que cambió mientras se revisaba ya no puede restaurarse.
 w.localStorage.setItem(oldKey,JSON.stringify({...old,clientes:[{id:'c',nombre:'Cambio posterior',saldo:5}]}));
 w.confirm=()=>true; d.getElementById('confirmarRespaldo').click(); assert.equal(writes,0); assert.equal(snapshot,null); assert(!d.getElementById('modalRespaldo').classList.contains('open'));
 w.localStorage.setItem(oldKey,JSON.stringify(old)); b[1].click(); d.getElementById('confirmarRespaldo').click();
 assert.equal(w.localStorage.getItem(oldKey),JSON.stringify(old));
 const local=JSON.parse(w.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_mismo-id')); assert.equal(local.clientes[0].saldo,42);
 await new Promise(r=>setTimeout(r,1200)); assert.equal(writes,1); assert.equal(snapshot.payload.clientes[0].nombre,'Anterior');
 console.log('OK: copia anterior aislada y recuperación explícita sin borrar el original'); dom.window.close(); process.exit(0);
})().catch(e=>{console.error(e);dom.window.close();process.exit(1)});
