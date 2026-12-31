// Solo datos sintéticos; confirma que el aviso consulta, pero no altera operaciones.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;w.console={log(){},warn(){},error(){}};w.confirm=()=>true;w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};
let timers=[];w.setInterval=(fn,ms)=>{timers.push({fn,ms});return timers.length};w.clearInterval=()=>{};
const user={id:'test-aviso',email:'test@example.invalid',user_metadata:{username:'Test'}};
let snapshot={payload:{clientes:[{id:'c1',nombre:'Ana',saldo:100,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
let rows=[], errorCount=false, deferred=null, calls=[], rpcCount=0, authChange;
w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{authChange=fn;return {data:{subscription:{unsubscribe(){}}}}},getSession:async()=>({data:{session:{user}}})},from:table=>{
 const filters={};let fields,opts; const q={select:(f,o)=>{fields=f;opts=o;return q},eq:(k,v)=>{filters[k]=v;return q},order:()=>q,
 limit:async()=>({data:rows.filter(r=>r.estado==='pendiente').slice(0,200),error:null}),
 maybeSingle:async()=>({data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null}),upsert:async()=>({error:null}),
 then:(resolve,reject)=>{calls.push({table,fields,opts,filters}); if(deferred){deferred.resolve=resolve;return} resolve(errorCount?{count:null,error:new Error('offline')}:{count:rows.filter(r=>r.estado==='pendiente').length,error:null})}};return q},
 rpc:async(name,args)=>{if(name==='gestor_listar_tarjetas_propias')return {data:[],error:null};rpcCount++;if(name==='gestor_registrar_sms_bpa'){snapshot={payload:args.p_payload,revision:snapshot.revision+1};rows.find(r=>r.id===args.p_id).estado='registrado';return {data:{ok:true,revision:snapshot.revision},error:null}};throw Error('unexpected');},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,90)), text=()=>d.getElementById('textoAvisoSms').textContent, refresh=async()=>{d.querySelector('#bottomMenu [data-section=inicio]').click();await tick()};
(async()=>{
 await tick(); assert.match(text(),/No hay comprobantes BPA pendientes/); assert.deepEqual(calls[0].filters,{user_id:'test-aviso',estado:'pendiente'});assert.equal(JSON.stringify(calls[0].opts),JSON.stringify({count:'exact',head:true}));assert.equal(calls[0].fields,'id');
 rows=[{id:'f1',fecha:'2025-12-02',monto:50.25,destino:'1111',estado:'pendiente'}];await refresh();assert.match(text(),/Hay 1 comprobante BPA pendiente/);
 d.getElementById('irPendientesSms').click();await tick();await tick();assert(d.getElementById('section-operaciones').classList.contains('visible'));assert.equal(d.getElementById('btnMostrarPendientes').getAttribute('aria-pressed'),'true');assert.equal(d.getElementById('bandejaSmsBpa').style.display,'block');assert.equal(d.getElementById('sub-recibir').style.display,'none');assert.equal(d.getElementById('detallesListaSms').open,true);assert.equal(d.activeElement.id,'cargarSmsPendientes');assert.match(d.getElementById('listaSmsPendientes').textContent,/50\.25/);
 const elegido=d.getElementById('clienteSmsOrden');elegido.value='c1';elegido.dispatchEvent(new w.Event('change'));
 d.getElementById('btnMostrarRecibir').click();assert.equal(d.getElementById('bandejaSmsBpa').style.display,'none');assert.equal(d.getElementById('sub-recibir').style.display,'block');d.getElementById('recibirMonto').value='123';
 d.getElementById('btnMostrarTransferir').click();assert.equal(d.getElementById('sub-recibir').style.display,'none');assert.equal(d.getElementById('sub-transferir').style.display,'block');
 d.getElementById('btnMostrarPendientes').click();await tick();assert.equal(elegido.value,'c1');assert.equal(d.getElementById('recibirMonto').value,'123');assert.equal(d.getElementById('btnMostrarPendientes').getAttribute('aria-pressed'),'true');assert.equal(rpcCount,0);assert.equal(d.getElementById('detallesListaSms').open,true);
 let select=d.querySelector('#listaSmsPendientes select');select.value='c1';d.querySelector('#listaSmsPendientes button').click();d.getElementById('confirmarRevisarSms').click();await tick();assert.equal(rpcCount,1);assert.match(text(),/No hay comprobantes BPA pendientes/);assert.equal(snapshot.payload.transferencias.length,1);assert.equal(snapshot.payload.clientes[0].saldo,49.75);
 rows=Array.from({length:201},(_,i)=>({id:String(i),estado:'pendiente'}));await refresh();assert.match(text(),/201 comprobantes/);
 errorCount=true;await refresh();assert.match(text(),/No se pudo consultar/);errorCount=false;
 Object.defineProperty(w.navigator,'onLine',{configurable:true,value:false});w.dispatchEvent(new w.Event('offline'));assert.match(text(),/Sin conexión/);let previous=calls.length;await refresh();assert.equal(calls.length,previous);Object.defineProperty(w.navigator,'onLine',{configurable:true,value:true});
 await refresh();assert.match(text(),/201 comprobantes/);rows=[];timers.find(t=>t.ms===45000).fn();await tick();assert.match(text(),/No hay/);
 deferred={};refresh();await tick();assert.match(text(),/Consultando/);await authChange('SIGNED_OUT',null);deferred.resolve({count:201,error:null});deferred=null;await tick();assert.doesNotMatch(text(),/201/);assert.match(text(),/Consultá/);
 assert.equal(rpcCount,1);console.log('OK: aviso BPA en portada, conteo completo, navegación, errores y aislamiento');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
