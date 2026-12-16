/* Bandeja sintética, sin conexiones de red ni datos de clientes reales. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};let aceptar=true,avisos=0;w.confirm=()=>{avisos++;return aceptar};
const session={user:{id:'owner-synthetic',email:'test@example.invalid',user_metadata:{username:'Prueba'}}};
let snapshot={payload:{clientes:[{id:'a',nombre:'Ana',saldo:100,comision:0},{id:'b',nombre:'Beto',saldo:200,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
let inbox=[1,2,3,4].map(i=>({id:'sms'+i,fecha:'2025-12-02',monto:i<=2?10:i===3?20:5,destino:i<=2?'1111':'111'+i,estado:'pendiente',referencia:i<=2?'REF1':'REF'+i,tipo:'tarjeta',texto_original:'Beneficiario: 9234XXXXXXXX'+(i<=2?'1111':'111'+i)}));
let calls=[],orderCalls=[],espera=null,falloTrasGuardar=false;
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const q={select:()=>q,eq:()=>q,order:(k,opt)=>{if(table==='gestor_sms_bpa')orderCalls.push([k,opt.ascending]);return q},limit:async()=>({data:inbox.filter(x=>x.estado==='pendiente').map(x=>({...x})),error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null}),upsert:async()=>({error:null})};return q},rpc:async(name,args)=>{if(name!=='gestor_registrar_sms_bpa')return {data:{ok:true,revision:2},error:null};calls.push(args);if(espera)await espera;if(args.p_revision!==snapshot.revision)return {data:{ok:false,error:'conflicto'},error:null};const item=inbox.find(x=>x.id===args.p_id);if(!item || item.estado!=='pendiente')return {data:{ok:false,error:'ya_registrado'},error:null};snapshot={payload:structuredClone(args.p_payload),revision:snapshot.revision+1};item.estado='registrado';if(falloTrasGuardar)throw Error('respuesta perdida');return {data:{ok:true,revision:snapshot.revision},error:null};},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,80)),el=id=>d.getElementById(id);
(async()=>{
 await tick();el('cargarSmsPendientes').click();await tick();assert.deepEqual(orderCalls.slice(-2),[['created_at',true],['id',true]]);
 const select=el('clienteSmsOrden'),button=el('asignarSmsOrden');assert(button.disabled);assert.match(el('siguienteSmsOrden').textContent,/REF1/);
 select.value='a';select.dispatchEvent(new w.Event('change'));assert(!button.disabled);assert.match(el('siguienteSmsOrden').textContent,/Cliente: Ana/);
 // Los filtros nunca saltan el primer comprobante de la cola.
 el('filtroSmsBusqueda').value='REF4';el('filtroSmsBusqueda').dispatchEvent(new w.Event('input'));assert.match(el('siguienteSmsOrden').textContent,/REF1/);
 let liberar;espera=new Promise(r=>{liberar=r});button.click();button.click();await tick();assert.equal(calls.length,1);assert(button.disabled);assert(select.disabled);assert.equal(snapshot.payload.transferencias.length,0);liberar();espera=null;await tick();
 assert.equal(snapshot.payload.transferencias.length,1);assert.equal(snapshot.payload.transferencias[0].smsBpaId,'sms1');assert.equal(snapshot.payload.transferencias[0].clienteId,'a');assert.equal(snapshot.payload.clientes[0].saldo,90);assert.equal(select.value,'a');assert.match(el('siguienteSmsOrden').textContent,/REF1/);assert(!button.disabled);
 // Un posible duplicado exige confirmación, y cancelar no registra nada.
 aceptar=false;button.click();await tick();assert.equal(avisos,1);assert.equal(calls.length,1);assert.match(el('siguienteSmsOrden').textContent,/REF1/);
 aceptar=true;button.click();await tick();assert.equal(calls.length,2);assert.equal(snapshot.payload.clientes[0].saldo,80);assert.match(el('siguienteSmsOrden').textContent,/REF3/);assert.equal(select.value,'a');
 // El usuario decide cuándo pasar al otro cliente.
 select.value='b';select.dispatchEvent(new w.Event('change'));button.click();await tick();assert.equal(calls.length,3);assert.equal(snapshot.payload.transferencias[2].clienteId,'b');assert.equal(snapshot.payload.clientes[1].saldo,180);assert.match(el('siguienteSmsOrden').textContent,/REF4/);
 // Si se pierde la respuesta tras guardar, jamás se avanza sin revisar.
 falloTrasGuardar=true;button.click();await tick();assert.equal(calls.length,4);assert(button.disabled);assert.match(el('siguienteSmsOrden').textContent,/Recargá la aplicación/);el('cargarSmsPendientes').click();await tick();assert(button.disabled);button.click();assert.equal(calls.length,4);assert.equal(snapshot.payload.transferencias.length,4);
 console.log('OK: asignación consecutiva, cliente elegido, concurrencia, duplicados y respuesta perdida');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
