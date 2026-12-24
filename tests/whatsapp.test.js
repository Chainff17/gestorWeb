// Datos ficticios; no se abre WhatsApp ni se contacta ningún servicio real.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document,el=id=>d.getElementById(id);w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.confirm=()=>true;
const date=new Date(2025,11,2).getTime();
const client={id:'a',nombre:'Ana',saldo:49.75,comision:0,whatsapp:'5351234567'};
const op={id:'t1',clienteId:'a',monto:50.25,saldoAntes:100,fecha:date,numeroOp:1,tipoDestino:'tarjeta',numeroDestino:'9234XXXXXXXX1111',referenciaBpa:'T123TEST',smsBpaId:'sms1'};
let original='Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nOrdenante: 9212XXXXXXXX2222\nMonto: 50.25 CUP\nNro. Transaccion: T123TEST\nSaldo restante: CR 900.00 CUP';
let wait=null, selects=[];
const snapshot={payload:{clientes:[client],recibos:[],transferencias:[op],finanzas:[]},revision:1};
const session={user:{id:'user-test',email:'test@example.invalid',user_metadata:{username:'Prueba'}}};
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const filters={};const q={select:fields=>{if(table==='gestor_sms_bpa')selects.push(fields);return q},eq:(k,v)=>{filters[k]=v;return q},order:()=>q,limit:async()=>({data:[],error:null}),maybeSingle:async()=>{if(table==='gestor_sms_bpa'&&wait)await wait;return {data:table==='gestor_preferencias'?null:table==='gestor_sms_bpa'?{monto:50.25,texto_original:original}:structuredClone(snapshot),error:null}},upsert:async()=>({error:null})};return q},rpc:async()=>({data:{ok:true,revision:2},error:null}),functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
const js=[...d.querySelectorAll('script:not([src])')].pop().textContent.replace('    async function prepararWhatsappTransferencia(id, foco, grupo = false) {','    window.__estado=state; window.__preparar=prepararWhatsappTransferencia; window.__normalizar=normalizarWhatsappCliente;\n    async function prepararWhatsappTransferencia(id, foco, grupo = false) {');w.eval(js);
const tick=()=>new Promise(r=>setTimeout(r,80));
(async()=>{
 await tick();
 assert.equal(w.__normalizar('+53 (5123) 4567'),'5351234567');for(const bad of ['005351234567','123','+53x51234567','+1234567890123456'])assert.throws(()=>w.__normalizar(bad));
 d.querySelector('#bottomMenu [data-section=historial]').click();
 assert(d.querySelector('#listaHistorial [data-action=whatsapp-transfer]'));
 let b=d.querySelector('#listaHistorial [data-action=whatsapp-transfer]');b.click();await tick();
 assert(el('modalWhatsapp').classList.contains('open'));assert.match(el('destinoWhatsapp').textContent,/Ana\nWhatsApp: \+5351234567/);assert.match(el('estadoWhatsapp').textContent,/SMS BPA adaptado/);
 let message=el('mensajeWhatsapp').textContent;assert.match(message,/Saldo Restante: 49\.75 CUP/);assert.match(message,/Saldo de Gestor/);assert(!message.includes('900.00'));assert(!message.includes('9212XXXXXXXX2222'));assert(el('abrirWhatsapp').getAttribute('href').startsWith('https://wa.me/5351234567?text='));assert.equal(decodeURIComponent(el('abrirWhatsapp').getAttribute('href').split('?text=')[1]),message);
 let ev=new w.MouseEvent('click',{bubbles:true,cancelable:true});w.__estado.clientes[0].whatsapp='5359999999';el('abrirWhatsapp').dispatchEvent(ev);assert(ev.defaultPrevented);assert(!el('modalWhatsapp').classList.contains('open'));
 w.__estado.clientes[0].whatsapp='5351234567';original+='\nClave: 123456';await w.__preparar('t1',b);message=el('mensajeWhatsapp').textContent;assert.match(el('estadoWhatsapp').textContent,/resumen interno/);assert.match(message,/Saldo restante del cliente: 49\.75 CUP/);assert(!message.includes('900.00'));assert(!message.includes('Clave'));el('cancelarWhatsapp').click();
 original=original.replace('\nClave: 123456','');
 // No se expone una tarjeta completa aunque el original la incluya.
 original=original.replace('9234XXXXXXXX1111','9234123456781111');await w.__preparar('t1',b);assert.match(el('estadoWhatsapp').textContent,/SMS BPA adaptado/);assert(!el('mensajeWhatsapp').textContent.includes('9234123456781111'));assert.match(el('mensajeWhatsapp').textContent,/9234XXXXXXXX1111/);el('cancelarWhatsapp').click();
 original=original.replace('9234123456781111','9234XXXXXXXX1111');
 let release;wait=new Promise(r=>release=r);const pending=w.__preparar('t1',b);assert(el('abrirWhatsapp').hidden);w.__estado.transferencias[0].monto=51;release();await pending;assert(!el('modalWhatsapp').classList.contains('open'));assert(!el('abrirWhatsapp').hasAttribute('href'));wait=null;w.__estado.transferencias[0].monto=50.25;
 // Cancelar durante una consulta impide que aparezca un enlace tardío.
 let releaseCancel;wait=new Promise(r=>releaseCancel=r);const cancelled=w.__preparar('t1',b);el('cancelarWhatsapp').click();releaseCancel();await cancelled;assert(!el('modalWhatsapp').classList.contains('open'));assert(!el('abrirWhatsapp').hasAttribute('href'));wait=null;
 w.__estado.clientes[0].whatsapp='';await w.__preparar('t1',b);assert(!el('modalWhatsapp').classList.contains('open'));assert.match(el('toast').textContent,/Agregá el WhatsApp/);
 // Compartir con grupo no exige un número personal y advierte a todos los integrantes.
 const group=d.querySelector('#listaHistorial [data-action=whatsapp-grupo]');assert(group);group.click();await tick();assert(el('modalWhatsapp').classList.contains('open'));assert.match(el('destinoWhatsapp').textContent,/elegí el grupo en WhatsApp/);assert.match(el('avisoWhatsapp').textContent,/Todos sus integrantes/);assert.match(el('mensajeWhatsapp').textContent,/^Cliente: Ana/);assert.match(el('mensajeWhatsapp').textContent,/Saldo Restante: 49\.75 CUP/);assert(!el('mensajeWhatsapp').textContent.includes('900.00'));assert(el('abrirWhatsapp').getAttribute('href').startsWith('https://wa.me/?text='));
 const ge=new w.MouseEvent('click',{bubbles:true,cancelable:true});w.__estado.transferencias[0].saldoAntes=101;el('abrirWhatsapp').dispatchEvent(ge);assert(ge.defaultPrevented);assert(!el('modalWhatsapp').classList.contains('open'));w.__estado.transferencias[0].saldoAntes=100;
 // Enviar a grupo durante una consulta cancelada no abre un enlace obsoleto.
 let releaseGroup;wait=new Promise(r=>releaseGroup=r);const late=w.__preparar('t1',group,true);el('cancelarWhatsapp').click();releaseGroup();await late;assert(!el('abrirWhatsapp').hasAttribute('href'));wait=null;

 // El número se añade, se edita y se quita sin afectar los clientes legados.
 d.querySelector('#bottomMenu [data-section=clientes]').click();el('clienteNombre').value='Nueva';el('clienteWhatsapp').value='+53 5123 4567';el('clienteComision').value='0';el('btnAgregarCliente').click();await tick();const created=w.__estado.clientes.find(c=>c.nombre==='Nueva');assert.equal(created.whatsapp,'5351234567');
 const edit=d.querySelector(`[data-action="edit-cliente"][data-id="${created.id}"]`);assert(edit);edit.click();assert.equal(el('mcWhatsapp').value,'5351234567');el('mcWhatsapp').value='';el('mcGuardar').click();assert(!('whatsapp' in created));
 assert(selects.includes('texto_original,monto'));console.log('OK: WhatsApp, teléfono, SMS adaptado, privacidad y cambios concurrentes');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
