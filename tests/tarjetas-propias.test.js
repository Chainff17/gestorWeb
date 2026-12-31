// Cuentas y comprobantes ficticios; no se usa ninguna API real.
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document,el=id=>d.getElementById(id);
w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};let aceptar=true,avisos=[];w.confirm=t=>{avisos.push(t);return aceptar};
const session={user:{id:'usuario-test',email:'test@example.invalid',user_metadata:{username:'Test'}}};
const snapshot={payload:{clientes:[{id:'a',nombre:'Ana',saldo:100,comision:0},{id:'tarjeta-propia:tarjeta1',nombre:'Cliente homónimo',saldo:40,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
const inbox=[{id:'sms1',fecha:'2025-12-02',monto:50.25,destino:'1111',estado:'pendiente',referencia:'REF1',tipo:'tarjeta'},{id:'sms2',fecha:'2025-12-02',monto:20,destino:'2222',estado:'pendiente',referencia:'REF2',tipo:'tarjeta'},{id:'sms3',fecha:'2025-12-02',monto:10,destino:'1111',estado:'pendiente',referencia:'REF3',tipo:'monedero',destino_completo:'5350001111',id_monedero:'ID1'},{id:'sms4',fecha:'2025-12-02',monto:15,destino:'9999',estado:'pendiente',referencia:'REF4',tipo:'tarjeta'}];
let tarjetas=[],calls=[],mode='',wait=null,authChange;
w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{authChange=fn;return {data:{subscription:{unsubscribe(){}}}}},getSession:async()=>({data:{session}})},from:table=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:table==='gestor_sms_bpa'?inbox.filter(x=>x.estado==='pendiente').map(x=>({...x})):[],error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null}),upsert:async()=>({error:null}),then:resolve=>resolve({count:inbox.filter(x=>x.estado==='pendiente').length,error:null})};return q},rpc:async(name,args)=>{
 calls.push({name,args:structuredClone(args)});
 if(name==='gestor_listar_tarjetas_propias') return mode==='cardload-fail' ? {data:null,error:{message:'falló'}} : {data:structuredClone(tarjetas),error:null};
 if(name==='gestor_crear_tarjeta_propia'){if(tarjetas.some(x=>x.ultimos===args.p_ultimos))return {data:{ok:false,error:'ultimos_existentes'}};tarjetas.push({id:'tarjeta1',nombre:args.p_nombre,ultimos:args.p_ultimos,saldo:0,entradas:[]});return {data:{ok:true}};}
 if(name==='gestor_asignar_sms_tarjeta_propia_v2'){
  if(wait)await wait;
  const card=tarjetas.find(x=>x.id===args.p_tarjeta),sms=inbox.find(x=>x.id===args.p_sms);
  if(!sms||sms.estado!=='pendiente')return {data:{ok:false,error:'ya_registrado'}};
  if(card.saldo!==args.p_saldo_esperado)return {data:{ok:false,error:'saldo_cambio'}};
  const distinto=sms.tipo!=='tarjeta'||sms.destino!==card.ultimos; if(distinto&&!args.p_confirmar_destino_distinto)return {data:{ok:false,error:'confirmacion_destino'}};
  sms.estado='registrado';card.saldo+=sms.monto;card.entradas.unshift({id:'entrada-'+sms.id+'-'+card.entradas.length,fecha:sms.fecha,monto:sms.monto,referencia:sms.referencia,sms_id:sms.id,destino_distinto:distinto,revertido:false});
  if(mode==='lost')throw Error('respuesta perdida');return {data:{ok:true}};
 }
 if(name==='gestor_revertir_entrada_tarjeta_propia'){const c=tarjetas[0],e=c.entradas.find(x=>x.id===args.p_entrada);if(!e||e.revertido)return {data:{ok:false,error:'ya_procesado'}};e.revertido=true;c.saldo-=e.monto;inbox.find(s=>s.id===e.sms_id).estado='pendiente';return {data:{ok:true}};}
 return {data:{ok:true,revision:2},error:null};},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,100));
(async()=>{
 await tick();el('quickSaldo').click();await tick();assert.match(el('listaTarjetasPropias').textContent,/No hay tarjetas/);
 el('nombreTarjetaPropia').value='Mi tarjeta';el('ultimosTarjetaPropia').value='1111';el('crearTarjetaPropia').click();await tick();assert.equal(tarjetas[0].saldo,0);assert.match(el('listaTarjetasPropias').textContent,/Mi tarjeta.*1111.*\$0.00/s);assert.match(el('tarjetasPropias').textContent,/no están incluidas en el respaldo JSON/);
 el('abrirAcciones').click();el('accionPendientes').click();await tick();
 const first=()=>el('listaSmsPendientes').querySelector('[data-sms-id="sms1"]');
 const valorTarjeta=select=>select.querySelector('option[data-tarjeta-id="tarjeta1"]').value;
 assert(first());assert.equal(el('listaSmsPendientes').querySelectorAll('select').length,4);assert.equal(first().closest('.sms-card').querySelectorAll('button').length,1);
 assert([...first().options].some(x=>x.textContent==='Ana'));assert.match(first().querySelector('option[data-tarjeta-id="tarjeta1"]').textContent,/Mi tarjeta.*1111/);
 assert.notEqual(valorTarjeta(first()),'tarjeta-propia:tarjeta1');assert([...first().options].some(x=>x.value==='tarjeta-propia:tarjeta1' && !x.dataset.tarjetaId));
 first().value='tarjeta-propia:tarjeta1';first().nextElementSibling.click();assert.match(el('detalleRevisarSms').textContent,/Cliente: Cliente homónimo/);assert.equal(calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').length,0);el('cancelarRevisarSms').click();
 first().value=valorTarjeta(first());let b=first().nextElementSibling;aceptar=false;b.click();await tick();assert.equal(calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').length,0);assert.match(avisos.at(-1),/no confirman la tarjeta completa.*Saldo después.*\$50.25/s);
 aceptar=true;mode='lost';first().value=valorTarjeta(first());b=first().nextElementSibling;let release;wait=new Promise(r=>release=r);b.click();b.click();await tick();assert.equal(calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').length,1);release();wait=null;await tick();await tick();assert.equal(tarjetas[0].saldo,50.25);assert.equal(inbox[0].estado,'registrado');assert.equal(snapshot.payload.clientes[0].saldo,100);assert.equal(snapshot.payload.transferencias.length,0);assert.match(el('toast').textContent,/confirmar|reintentar/);
 el('quickSaldo').click();await tick();assert.match(el('listaTarjetasPropias').textContent,/\$50.25.*REF1/s);const revert=()=>[...el('listaTarjetasPropias').querySelectorAll('button')].find(x=>x.textContent==='Revertir entrada');revert().click();await tick();assert.equal(tarjetas[0].saldo,0);assert.equal(inbox[0].estado,'pendiente');assert.equal(snapshot.payload.clientes[0].saldo,100);assert.match(el('listaTarjetasPropias').textContent,/Revertida/);
 el('abrirAcciones').click();el('accionPendientes').click();await tick();first().value=valorTarjeta(first());mode='';first().nextElementSibling.click();await tick();assert.equal(tarjetas[0].saldo,50.25);assert.equal(snapshot.payload.clientes[0].saldo,100);
 // Destino diferente y monedero permiten selección, exigen confirmación y conservan auditoría.
 el('abrirAcciones').click();el('accionPendientes').click();await tick();
 const escoger=id=>el('listaSmsPendientes').querySelector('[data-sms-id="'+id+'"]');
 aceptar=false;escoger('sms2').value=valorTarjeta(escoger('sms2'));escoger('sms2').nextElementSibling.click();await tick();
 assert.match(avisos.at(-1),/tarjeta terminada en 2222.*no cambia el destino real.*Mi tarjeta.*1111/s);
 assert.equal(inbox[1].estado,'pendiente');
 aceptar=true;escoger('sms2').value=valorTarjeta(escoger('sms2'));escoger('sms2').nextElementSibling.click();await tick();
 assert.equal(inbox[1].estado,'registrado');assert.equal(tarjetas[0].saldo,70.25);assert.equal(calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').at(-1).args.p_confirmar_destino_distinto,true);
 // El mismo desplegable también permite asignación consecutiva con confirmación.
 const orden=el('clienteSmsOrden'), siguiente=el('asignarSmsOrden');orden.value=valorTarjeta(orden);orden.dispatchEvent(new w.Event('change'));
 assert.match(el('siguienteSmsOrden').textContent,/Tarjeta propia: Mi tarjeta/);assert.equal(siguiente.disabled,false);
 aceptar=false;siguiente.click();await tick();assert.equal(inbox[2].estado,'pendiente');
 assert.match(avisos.at(-1),/monedero terminado en 1111.*no cambia el destino real.*Mi tarjeta/s);
 aceptar=true;wait=new Promise(r=>release=r);const prevCalls=calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').length;siguiente.click();siguiente.click();await tick();
 assert(siguiente.disabled);assert(orden.disabled);assert.equal(calls.filter(x=>x.name==='gestor_asignar_sms_tarjeta_propia_v2').length,prevCalls+1);
 release();wait=null;await tick();await tick();assert.equal(inbox[2].estado,'registrado');assert.equal(tarjetas[0].saldo,80.25);
 assert.equal(orden.value,valorTarjeta(orden));assert.match(el('siguienteSmsOrden').textContent,/REF4.*Tarjeta propia: Mi tarjeta/);assert(!siguiente.disabled);assert.equal(snapshot.payload.clientes[1].saldo,40);
 // Si falla la consulta, la tarjeta no se convierte accidentalmente en cliente.
 mode='cardload-fail';el('cargarSmsPendientes').click();await tick();assert.equal(orden.value,'');assert(siguiente.disabled);assert.match(el('estadoTarjetasPendientes').textContent,/No se pudieron consultar/);
 assert([...orden.options].some(o=>o.value==='tarjeta-propia:tarjeta1'&&!o.dataset.tarjetaId));mode='';el('cargarSmsPendientes').click();await tick();assert(orden.querySelector('option[data-tarjeta-id="tarjeta1"]'));
 el('quickSaldo').click();await tick();assert.match(el('listaTarjetasPropias').textContent,/Destino distinto al de la tarjeta/);assert.equal(snapshot.payload.clientes[0].saldo,100);
 // Una respuesta tardía tras cerrar sesión nunca vuelve a mostrar datos del usuario anterior.
 el('quickSaldo').click();await tick();[...el('listaTarjetasPropias').querySelectorAll('p')].find(p=>p.textContent.includes('REF1')&&!p.textContent.includes('Revertida')).nextElementSibling.click();await tick();el('abrirAcciones').click();el('accionPendientes').click();await tick();first().value=valorTarjeta(first());wait=new Promise(r=>release=r);first().nextElementSibling.click();await tick();await authChange('SIGNED_OUT',null);release();wait=null;await tick();assert.equal(el('listaTarjetasPropias').textContent,'');assert(!el('appContent').classList.contains('show'));
 console.log('OK: tarjetas propias, asignación, respuesta perdida, reversión y saldos separados');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
