const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document; w.console={log(){},warn(){},error(){}}; w.confirm=()=>true; w.HTMLCanvasElement.prototype.getContext=()=>({}); w.Chart=class{destroy(){}}; w.XLSX={};
const originalCard='Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nNro. Transaccion: T999TEST\nSaldo restante: CR 900.00 CUP';
const originalWallet='Banco Popular de Ahorro: La recarga de la cuenta CUP se realizo con exito.\n\nId Transaccion: BR000TEST\nSaldo Restante: 900.00 CUP.';
let lastId='', copied='', offline=false; Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async s=>{copied=s;}}});
const session={user:{id:'sms-referencias',email:'x@example.invalid',user_metadata:{username:'Test'}}};
let snapshot={payload:{clientes:[{id:'c1',nombre:'Ana',saldo:500,comision:0}],recibos:[],transferencias:[{id:'legacy',clienteId:'c1',monto:1,saldoAntes:501,fecha:new Date(2025,11,1).getTime(),numeroOp:1,tipoDestino:'tarjeta',numeroDestino:'••••3333',smsBpaId:'old'}],finanzas:[]},revision:1};
const inbox=[{id:'f1',fecha:'2025-12-02',monto:50.25,destino:'1111',estado:'pendiente',referencia:'T999TEST',tipo:'tarjeta',fecha_fuente:'sms'},{id:'f2',fecha:'2025-12-03',monto:100.25,destino:'2222',estado:'pendiente',referencia:'BR000TEST',tipo:'monedero',fecha_fuente:'recepcion',destino_completo:'5350002222',id_monedero:'TMW000TEST'}];
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const q={select:()=>q,eq:(k,v)=>{if(k==='id')lastId=v;return q},order:()=>q,limit:async()=>({data:inbox.filter(i=>i.estado==='pendiente'),error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:table==='gestor_sms_bpa'?{referencia:lastId==='old'?'LEGACYREF':null,id_monedero:null,texto_original:lastId==='f1'?originalCard:lastId==='f2'?originalWallet:null}:JSON.parse(JSON.stringify(snapshot)),error:table==='gestor_sms_bpa' && offline ? {message:'offline'} : null}),upsert:async()=>({error:null})};return q},rpc:async(name,args)=>{if(name==='gestor_registrar_sms_bpa'){snapshot={payload:args.p_payload,revision:snapshot.revision+1};inbox.find(x=>x.id===args.p_id).estado='registrado';return {data:{ok:true,revision:snapshot.revision},error:null};}return {data:{ok:true,revision:2},error:null}},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,75));
async function registrar(){let select=d.querySelector('#listaSmsPendientes select');select.value='c1';d.querySelector('#listaSmsPendientes button').click();await tick();}
(async()=>{
 await tick();d.getElementById('cargarSmsPendientes').click();await tick();assert.match(d.getElementById('listaSmsPendientes').textContent,/Id Monedero: TMW000TEST/);
 await registrar();await registrar();let [,card,wallet]=snapshot.payload.transferencias;
 assert.equal(card.referenciaBpa,'T999TEST');assert.equal(wallet.referenciaBpa,'BR000TEST');assert.equal(wallet.idMonederoBpa,'TMW000TEST');assert.equal(wallet.tipoDestino,'monedero');assert.equal(wallet.numeroDestino,'5350002222');assert.equal(wallet.fechaFuenteBpa,'recepcion');assert.equal(snapshot.payload.clientes[0].saldo,349.5);
 d.querySelector('#bottomMenu [data-section=historial]').click();
 d.querySelector(`#listaHistorial [data-action="copy-transfer"][data-id="${wallet.id}"]`).click();await tick();
 assert.equal(copied,originalWallet);assert(!JSON.stringify(snapshot.payload).includes('Saldo Restante'));
 offline=true;copied='';d.querySelector(`#listaHistorial [data-action="copy-transfer"][data-id="${wallet.id}"]`).click();await tick();assert.equal(copied,'');offline=false;
 d.querySelector(`#listaHistorial [data-action="copy-transfer"][data-id="${card.id}"]`).click();await tick();assert.equal(copied,originalCard);
 d.querySelector('#listaHistorial [data-action="copy-transfer"][data-id="legacy"]').click();await tick();assert.match(copied,/Nro\. Transacción: LEGACYREF/);
 console.log('OK: copia literal de SMS y resumen etiquetado para antiguos');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
