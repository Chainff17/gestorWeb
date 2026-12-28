// Comprobantes y cuentas ficticios. No se usa la red ni la base de producción.
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const card='Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nOrdenante: 9212XXXXXXXX2222\nMonto: 50.25 CUP\nNro. Transaccion: T123TEST\nSaldo restante: CR 900.00 CUP';
const wallet='Banco Popular de Ahorro: La recarga de la cuenta CUP se realizo con exito.\nmovil del monedero recargado:5350002222\nImporte Recargado:100.25 CUP.\nId Monedero: TMW000TEST.\nId Transaccion: BR000TEST\nSaldo Restante: 999.99 CUP.';
const tick=()=>new Promise(r=>setTimeout(r,90));
async function setup(){
 const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document,el=id=>d.getElementById(id);
 w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.confirm=()=>true;
 let copied='';Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async x=>{copied=x}}});
 const session={user:{id:'synthetic',email:'test@example.invalid',user_metadata:{username:'Prueba'}}};
 let snapshot={payload:{clientes:[{id:'a',nombre:'Ana',saldo:100,comision:0},{id:'b',nombre:'Beto',saldo:200,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
 let inbox=[], calls=[], mode='ok',waitReceive=null,waitRegister=null;
 w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{
  const filters={};const q={select:()=>q,eq:(k,v)=>{filters[k]=v;return q},order:()=>q,limit:async()=>({data:inbox.filter(i=>i.estado==='pendiente').map(i=>({...i})),error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:table==='gestor_sms_bpa'?(inbox.find(i=>i.referencia===filters.referencia || i.id===filters.id) || null):structuredClone(snapshot),error:null}),upsert:async()=>({error:null})};return q;
 },rpc:async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='gestor_recibir_sms_bpa_v2'){
   if(waitReceive)await waitReceive;
   if(mode==='receive-error')return {error:Error('network')};
   let item=inbox.find(i=>i.referencia===args.p_referencia);
   if(!item){item={id:'id-'+args.p_referencia,referencia:args.p_referencia,fecha:args.p_fecha,monto:args.p_monto,destino:args.p_destino,tipo:args.p_tipo,fecha_fuente:args.p_fecha_fuente,destino_completo:args.p_destino_completo,id_monedero:args.p_id_monedero,texto_original:null,estado:'pendiente'};inbox.push(item)}
   if(item.fecha!==args.p_fecha || item.monto!==args.p_monto || item.destino!==args.p_destino || item.tipo!==args.p_tipo || item.destino_completo!==args.p_destino_completo || item.id_monedero!==args.p_id_monedero)return {data:{ok:false,error:'referencia_conflictiva'},error:null};
   if(mode==='receive-lost') throw Error('respuesta perdida');
   return {data:{ok:true,estado:item.estado},error:null};
  }
  if(name==='gestor_registrar_sms_bpa'){
   if(waitRegister)await waitRegister;
   const item=inbox.find(i=>i.id===args.p_id);
   if(mode==='conflict'||args.p_revision!==snapshot.revision)return {data:{ok:false,error:'conflicto'},error:null};
   if(!item||item.estado!=='pendiente')return {data:{ok:false,error:'ya_registrado'},error:null};
   snapshot={payload:structuredClone(args.p_payload),revision:snapshot.revision+1};item.estado='registrado';
   if(mode==='lost')throw Error('respuesta perdida');
   return {data:{ok:true,revision:snapshot.revision},error:null};
  }
  return {data:{ok:true,revision:2},error:null};
 },functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
 const script=[...d.querySelectorAll('script:not([src])')].pop().textContent.replace('    function analizarComprobanteManual(texto, fechaIndicada) {','    window.__estado = state; window.__analizarManual = analizarComprobanteManual; window.__formatoManual = formatoComprobanteManual;\n    function analizarComprobanteManual(texto, fechaIndicada) {');w.eval(script);
 await tick();d.querySelector('#bottomMenu [data-section=historial]').click();d.querySelector('#abrirAcciones').click();d.getElementById('accionPendientes').click();el('btnMostrarComprobante').click();
 const input=(id,v,event='input')=>{el(id).value=v;el(id).dispatchEvent(new w.Event(event,{bubbles:true}))};
 return {dom,w,d,el,input,get snapshot(){return snapshot},get inbox(){return inbox},get calls(){return calls},get copied(){return copied},mode:v=>mode=v,waitReceive:v=>waitReceive=v,waitRegister:v=>waitRegister=v};
}
(async()=>{
 const x=await setup(),{w,d,el,input}=x;
 assert.equal(el('btnMostrarComprobante').getAttribute('aria-pressed'),'true');assert.equal(el('sub-comprobante').style.display,'block');assert.equal(el('bandejaSmsBpa').style.display,'none');assert.equal(el('clienteComprobanteManual').value,'');
 const before=JSON.stringify(x.snapshot.payload);input('textoComprobanteManual',card);el('revisarComprobanteManual').click();assert.match(el('detalleComprobanteManual').textContent,/Elegí el cliente/);assert(el('confirmarComprobanteManual').hidden);
 input('clienteComprobanteManual','a','change');el('revisarComprobanteManual').click();assert.match(el('detalleComprobanteManual').textContent,/Saldo actual del cliente: \$100\.00 CUP\nSaldo del cliente después: \$49\.75/);assert.doesNotMatch(el('detalleComprobanteManual').textContent,/900\.00|2222/);assert(!el('confirmarComprobanteManual').hidden);assert.equal(JSON.stringify(x.snapshot.payload),before);assert.equal(x.calls.filter(c=>c.name.includes('sms_bpa')).length,0);
 // Campo alterado tras revisar invalida la autorización; no se registra.
 input('textoComprobanteManual',card.replace('50.25','51.25'));assert(el('confirmarComprobanteManual').hidden);el('confirmarComprobanteManual').click();await tick();assert.equal(x.snapshot.payload.transferencias.length,0);
 input('textoComprobanteManual',card);el('revisarComprobanteManual').click();el('textoComprobanteManual').value=card+'\nClave: 123456';el('confirmarComprobanteManual').click();await tick();assert.equal(x.calls.filter(c=>c.name==='gestor_recibir_sms_bpa_v2').length,0);
 input('textoComprobanteManual',card);el('revisarComprobanteManual').click();let liberar;x.waitReceive(new Promise(r=>liberar=r));el('confirmarComprobanteManual').click();el('confirmarComprobanteManual').click();await tick();assert.equal(x.calls.filter(c=>c.name==='gestor_recibir_sms_bpa_v2').length,1);assert.equal(x.snapshot.payload.transferencias.length,0);liberar();x.waitReceive(null);await tick();await tick();
 assert.equal(x.snapshot.payload.transferencias.length,1);const op=x.snapshot.payload.transferencias[0];assert.equal(op.clienteId,'a');assert.equal(op.saldoAntes,100);assert.equal(op.numeroDestino,'9234XXXXXXXX1111');assert.equal(op.referenciaBpa,'T123TEST');assert.equal(x.snapshot.payload.clientes[0].saldo,49.75);assert.equal(x.snapshot.payload.clientes[1].saldo,200);assert.equal(x.inbox[0].estado,'registrado');assert.equal(el('textoComprobanteManual').value,'');assert(!el('whatsappComprobanteManual').hidden);assert.equal(el('whatsappComprobanteManual').dataset.id,op.id);assert(!el('whatsappGrupoComprobanteManual').hidden);assert.equal(el('whatsappGrupoComprobanteManual').dataset.id,op.id);
 // La plantilla segura se sincroniza con la operación; nunca contiene saldo o cuenta ordenante.
 assert.match(op.plantillaBpa,/\[SALDO DE GESTOR\]/);assert(!op.plantillaBpa.includes('900.00'));assert(!op.plantillaBpa.includes('Ordenante'));assert(!op.plantillaBpa.includes('2222'));
 const saved=structuredClone(op), fmt=w.__formatoManual(saved);
 assert.match(fmt,/Saldo Restante: 49\.75 CUP/);assert.match(fmt,/Beneficiario: 9234XXXXXXXX1111/);
 assert.match(w.__formatoManual({...saved,saldoAntes:200}),/Saldo Restante: 149\.75 CUP/);
 for(const changes of [{monto:51},{fecha:new Date(2025,11,3).getTime()},{referenciaBpa:'DISTINTA'},{numeroDestino:'9235XXXXXXXX1111'},{tipoDestino:'monedero'}]) assert.equal(w.__formatoManual({...saved,...changes}),null);
 for(const plantillaBpa of [saved.plantillaBpa+'\nClave: 123456',saved.plantillaBpa+'\nSaldo restante: 999.00 CUP',saved.plantillaBpa.replace('9234XXXXXXXX1111','9234123456781111'),saved.plantillaBpa.replace('[SALDO DE GESTOR]','Saldo restante: 999.00 CUP')]) assert.equal(w.__formatoManual({...saved,plantillaBpa}),null);
 // La opción de WhatsApp individual usa el mismo formato adaptado.
 w.__estado.clientes[0].whatsapp='5351234567';el('whatsappComprobanteManual').click();await tick();assert.match(el('mensajeWhatsapp').textContent,/La Transferencia fue completada/);assert.match(el('mensajeWhatsapp').textContent,/Saldo Restante: 49\.75 CUP/);assert.doesNotMatch(el('mensajeWhatsapp').textContent,/Ordenante|900\.00/);el('cancelarWhatsapp').click();delete w.__estado.clientes[0].whatsapp;
 // Tras el registro pegado, el mismo flujo permite copiar y abrir el grupo del cliente.
 w.__estado.clientes[0].grupoWhatsapp='https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV';
 let copiaDirecta='',destinoDirecto='',bloqueado=null;d.execCommand=()=>{copiaDirecta=[...d.querySelectorAll('textarea')].find(t=>t.style.left==='-9999px').value;return true};el('whatsappGrupoComprobanteManual').addEventListener('click',e=>{bloqueado=e.defaultPrevented;destinoDirecto=e.currentTarget.getAttribute('href');e.preventDefault()});el('whatsappGrupoComprobanteManual').click();assert.equal(bloqueado,false);assert.equal(destinoDirecto,'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV');assert.match(copiaDirecta,/Saldo Restante: 49\.75 CUP/);assert.match(copiaDirecta,/La Transferencia fue completada/);assert(!copiaDirecta.includes('Ordenante:')); assert(!copiaDirecta.includes('900.00'));
 d.execCommand=()=>false;el('whatsappGrupoComprobanteManual').click();await tick();assert(!el('copiarParaGrupo').hidden);assert(el('abrirWhatsapp').hidden);el('copiarParaGrupo').click();await tick();assert.equal(el('abrirWhatsapp').getAttribute('href'),'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV');assert.match(x.copied,/Saldo de Gestor/);assert(!x.copied.includes('900.00'));el('cancelarWhatsapp').click();delete w.__estado.clientes[0].grupoWhatsapp;
 assert(!JSON.stringify(x.snapshot).includes('900.00'));assert(!JSON.stringify(x.calls).includes('900.00'));assert(!JSON.stringify(x.calls).includes('9212XXXXXXXX2222'));assert.equal(x.inbox[0].texto_original,null);
 d.querySelector('#bottomMenu [data-section=historial]').click();d.querySelector(`[data-action=copy-transfer][data-id="${op.id}"]`).click();await tick();assert.match(x.copied,/La Transferencia fue completada/);assert.doesNotMatch(x.copied,/Ordenante|2222/);assert.match(x.copied,/Saldo Restante: 49\.75 CUP/);assert.match(x.copied,/Saldo de Gestor/);assert.doesNotMatch(x.copied,/900\.00/);
 // La misma referencia no puede registrarse otra vez, ni aunque se confirme el aviso.
 d.querySelector('#abrirAcciones').click();d.querySelector('#accionPendientes').click();el('btnMostrarComprobante').click();input('textoComprobanteManual',card);input('clienteComprobanteManual','a','change');el('revisarComprobanteManual').click();assert.match(el('detalleComprobanteManual').textContent,/Coinciden fecha, monto/);el('confirmarComprobanteManual').click();await tick();assert.equal(x.snapshot.payload.transferencias.length,1);assert.match(el('toast').textContent,/ya fue registrada/);
 // Recarga requiere fecha elegida y descuenta solo del cliente seleccionado.
 input('textoComprobanteManual',wallet);input('clienteComprobanteManual','b','change');el('revisarComprobanteManual').click();assert.match(el('detalleComprobanteManual').textContent,/Indicá la fecha real/);assert(el('confirmarComprobanteManual').hidden);
 input('fechaComprobanteManual','2025-12-03','change');el('revisarComprobanteManual').click();assert.match(el('detalleComprobanteManual').textContent,/Fecha: 2025-12-03 \(indicada por vos\)/);assert.match(el('detalleComprobanteManual').textContent,/Saldo del cliente después: \$99\.75/);el('confirmarComprobanteManual').click();await tick();await tick();assert.equal(x.snapshot.payload.transferencias.length,2);assert.equal(x.snapshot.payload.clientes[1].saldo,99.75);assert.equal(x.snapshot.payload.transferencias[1].idMonederoBpa,'TMW000TEST');assert.equal(x.snapshot.payload.transferencias[1].fechaFuenteBpa,'usuario');assert(!JSON.stringify(x.calls).includes('999.99'));
 const walletOp=x.snapshot.payload.transferencias.find(t=>t.idMonederoBpa==='TMW000TEST');assert(walletOp.plantillaBpa);assert(!walletOp.plantillaBpa.includes('999.99'));assert.match(w.__formatoManual(walletOp),/Saldo Restante: 99\.75 CUP/);assert.match(w.__formatoManual(walletOp),/Id Monedero: TMW000TEST/);
 // Las líneas desconocidas no se conservan, ni se afirma que el formato es copiable.
 const unsafe=await setup();unsafe.input('textoComprobanteManual',card+'\nClave: 123456');unsafe.input('clienteComprobanteManual','a','change');unsafe.el('revisarComprobanteManual').click();assert.match(unsafe.el('detalleComprobanteManual').textContent,/no se pudo conservar el formato/i);unsafe.el('confirmarComprobanteManual').click();await tick();await tick();assert.equal(unsafe.snapshot.payload.transferencias.length,1);assert(!unsafe.snapshot.payload.transferencias[0].plantillaBpa);assert(!JSON.stringify(unsafe.calls).includes('123456'));unsafe.dom.window.close();
 // Parser rechaza encabezados ambiguos y campos incompletos.
 for(const bad of [card+'\nBanco Popular de Ahorro: La Transferencia fue completada.',card+'\nMonto: 1.00 CUP',card.replace('50.25 CUP','0.00 CUP'),card.replace('2/12/2025','31/2/2025'),card.replace('T123TEST',''),card.replace('completada','rechazada')])assert.throws(()=>w.__analizarManual(bad,''));
 const full=w.__analizarManual(card.replace('9234XXXXXXXX1111','9234123456781111'),'');assert.equal(full.beneficiario_enmascarado,'9234XXXXXXXX1111');assert(!JSON.stringify(full).includes('12345678'));
 assert.throws(()=>w.__analizarManual(wallet,''),/fecha/);assert.throws(()=>w.__analizarManual(wallet+'\nId Transaccion: OTRA','2025-12-03'));
 x.dom.window.close();
 // Si cambia el estado después de revisar, no se llama a recepción.
 const y=await setup();y.input('textoComprobanteManual',card);y.input('clienteComprobanteManual','a','change');y.el('revisarComprobanteManual').click();y.w.__estado.clientes[0].saldo=90;y.el('confirmarComprobanteManual').click();await tick();assert.equal(y.calls.filter(c=>c.name==='gestor_recibir_sms_bpa_v2').length,0);assert.equal(y.snapshot.payload.transferencias.length,0);y.dom.window.close();
 // Respuesta perdida después de guardar: bloquear reintento y requerir revisión.
 const z=await setup();z.mode('lost');z.input('textoComprobanteManual',card);z.input('clienteComprobanteManual','a','change');z.el('revisarComprobanteManual').click();z.el('confirmarComprobanteManual').click();await tick();await tick();assert.equal(z.snapshot.payload.transferencias.length,1);assert.match(z.el('toast').textContent,/Recargá la aplicación/);z.el('revisarComprobanteManual').click();assert.match(z.el('detalleComprobanteManual').textContent,/recargá y revisá primero/i);z.el('confirmarComprobanteManual').click();await tick();assert.equal(z.calls.filter(c=>c.name==='gestor_registrar_sms_bpa').length,1);z.dom.window.close();
 // Si hay otra sesión o cambio financiero mientras se recibe, queda en pendientes sin descontar.
 const a=await setup();a.input('textoComprobanteManual',card);a.input('clienteComprobanteManual','a','change');a.el('revisarComprobanteManual').click();let release;a.waitReceive(new Promise(r=>release=r));a.el('confirmarComprobanteManual').click();await tick();a.w.__estado.clientes[0].saldo=90;release();await tick();assert.equal(a.inbox.length,1);assert.equal(a.inbox[0].estado,'pendiente');assert.equal(a.snapshot.payload.transferencias.length,0);assert.match(a.el('toast').textContent,/Pendientes/);a.dom.window.close();
 // Un SMS ya recibido con los mismos últimos cuatro pero distinto beneficiario no se asigna.
 const b=await setup();b.inbox.push({id:'existing',referencia:'T123TEST',fecha:'2025-12-02',monto:50.25,destino:'1111',tipo:'tarjeta',fecha_fuente:'sms',destino_completo:null,id_monedero:null,estado:'pendiente',texto_original:card.replace('9234XXXXXXXX1111','9235XXXXXXXX1111')});b.input('textoComprobanteManual',card);b.input('clienteComprobanteManual','a','change');b.el('revisarComprobanteManual').click();b.el('confirmarComprobanteManual').click();await tick();assert.match(b.el('toast').textContent,/ya está en Pendientes/i);assert.equal(b.snapshot.payload.transferencias.length,0);b.dom.window.close();
 // Si la app auxiliar lo recibe justo después de consultar, tampoco se acepta otro beneficiario visible.
 const race=await setup();race.input('textoComprobanteManual',card);race.input('clienteComprobanteManual','a','change');race.el('revisarComprobanteManual').click();let releaseRace;race.waitReceive(new Promise(r=>releaseRace=r));race.el('confirmarComprobanteManual').click();await tick();race.inbox.push({id:'race',referencia:'T123TEST',fecha:'2025-12-02',monto:50.25,destino:'1111',tipo:'tarjeta',fecha_fuente:'sms',destino_completo:null,id_monedero:null,estado:'pendiente',texto_original:card.replace('9234XXXXXXXX1111','9235XXXXXXXX1111')});releaseRace();await tick();assert.match(race.el('toast').textContent,/beneficiario no coincide/i);assert.equal(race.snapshot.payload.transferencias.length,0);race.dom.window.close();
 // Un saldo insuficiente se revisa explícitamente y genera el préstamo vinculado normal.
 const neg=await setup();neg.input('textoComprobanteManual',card.replace('50.25 CUP','150.25 CUP'));neg.input('clienteComprobanteManual','a','change');neg.el('revisarComprobanteManual').click();assert.match(neg.el('detalleComprobanteManual').textContent,/Saldo del cliente después: \$-50\.25/);neg.el('confirmarComprobanteManual').click();await tick();await tick();assert.equal(neg.snapshot.payload.clientes[0].saldo,-50.25);assert.equal(neg.snapshot.payload.finanzas[0].monto,50.25);assert.equal(neg.snapshot.payload.finanzas[0].transferenciaId,neg.snapshot.payload.transferencias[0].id);neg.dom.window.close();
 // El servidor puede haber recibido la fila aunque no haya llegado la respuesta: no se descuenta nada.
 const c=await setup();c.mode('receive-lost');c.input('textoComprobanteManual',card);c.input('clienteComprobanteManual','a','change');c.el('revisarComprobanteManual').click();c.el('confirmarComprobanteManual').click();await tick();assert.equal(c.inbox[0].estado,'pendiente');assert.equal(c.snapshot.payload.transferencias.length,0);assert.match(c.el('toast').textContent,/Revisá Pendientes/);c.dom.window.close();
 // Una revisión simultánea de otra sesión no se sobrescribe.
 const e=await setup();e.mode('conflict');e.input('textoComprobanteManual',card);e.input('clienteComprobanteManual','a','change');e.el('revisarComprobanteManual').click();e.el('confirmarComprobanteManual').click();await tick();assert.equal(e.snapshot.payload.transferencias.length,0);assert.equal(e.inbox[0].estado,'pendiente');assert(e.el('modalConflicto').classList.contains('open'));e.dom.window.close();
 console.log('OK: comprobante pegado, revisión, cliente, saldo seguro, idempotencia y respuesta perdida');
})().catch(e=>{console.error(e);process.exitCode=1});
