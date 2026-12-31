// Las consultas son de solo lectura y nunca usan comprobantes reales.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};
const session={user:{id:'tracking-user',email:'test@example.invalid',user_metadata:{username:'Test'}}};
const snapshot={payload:{clientes:[{id:'c1',nombre:'Ana',saldo:100,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
const rows=[{referencia:'PRUEBA123',fecha:'2025-12-02',monto:50.25,destino:'1111',tipo:'tarjeta',estado:'pendiente'}, {referencia:'TEST-2',fecha:'2025-12-03',monto:20,destino:'2222',tipo:'monedero',estado:'registrado'}];
let queries=[], rpc=0, failure=false, deferred=null, inboxFailure=false;
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{
 let filters={},fields='';const q={select:x=>{fields=x;return q},eq:(k,v)=>{filters[k]=v;return q},order:()=>q,
 limit:async()=>({data:inboxFailure?null:rows.filter(x=>x.estado==='pendiente'),error:inboxFailure?new Error('red'):null}),
 maybeSingle:async()=>{if(table==='gestor_sms_bpa'){queries.push({fields,filters});if(deferred)return new Promise(resolve=>{deferred.resolve=resolve});if(failure)return {data:null,error:new Error('red')};return {data:rows.find(x=>x.referencia===filters.referencia)||null,error:null};}return {data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null}},upsert:async()=>({error:null})};return q},
 rpc:async(name)=>{if(name==='gestor_listar_tarjetas_propias') return {data:[],error:null};rpc++;return {data:{ok:true,revision:2},error:null}},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,30)), input=d.getElementById('referenciaSeguimientoSms'), output=d.getElementById('resultadoSeguimientoSms');
async function consultar(text){input.value=text;input.dispatchEvent(new w.Event('input'));d.getElementById('buscarSeguimientoSms').click();await tick()}
(async()=>{
 await tick();assert.match(d.getElementById('estadoSyncRespaldo').textContent,/Última confirmación financiera.*SMS se consulta por separado/);
 const marca=w.localStorage.getItem('gestor_sync_confirmada_tracking-user'); Object.defineProperty(w.navigator,'onLine',{configurable:true,value:false}); d.getElementById('btnSyncNow').click(); assert.match(d.getElementById('estadoSyncRespaldo').textContent,/Sin conexión/); assert.equal(w.localStorage.getItem('gestor_sync_confirmada_tracking-user'),marca); Object.defineProperty(w.navigator,'onLine',{configurable:true,value:true});
 const before=JSON.stringify(snapshot);await consultar('***');assert.match(output.textContent,/Ingresá/);assert.equal(queries.length,0);
 await consultar('PRUEBA123');assert.match(output.textContent,/50\.25 CUP.*1111.*pendiente de asignar/);assert.match(output.textContent,/no confirma la acreditación/);
 assert.deepEqual(queries[0].filters,{user_id:'tracking-user',referencia:'PRUEBA123'});assert(!queries[0].fields.includes('texto_original'));
 await consultar('TEST-2');assert.match(output.textContent,/Recarga de monedero.*fue registrado/);
 await consultar('NOEXISTE');assert.match(output.textContent,/No se encontró en esta cuenta/);
 failure=true;await consultar('PRUEBA123');assert.match(output.textContent,/No se pudo consultar/);failure=false;
 deferred={};input.value='PRUEBA123';input.dispatchEvent(new w.Event('input'));d.getElementById('buscarSeguimientoSms').click();await tick();input.value='TEST-2';input.dispatchEvent(new w.Event('input'));deferred.resolve({data:rows[0],error:null});deferred=null;await tick();assert.equal(output.textContent,'');
 inboxFailure=true;d.getElementById('cargarSmsPendientes').click();await tick();assert.match(d.getElementById('estadoSmsPendientes').textContent,/podría estar desactualizada/);
 assert.equal(rpc,0);assert.equal(JSON.stringify(snapshot),before);assert.equal(rows[0].estado,'pendiente');
 console.log('OK: seguimiento BPA de solo lectura, estados, fallos y sincronización');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
