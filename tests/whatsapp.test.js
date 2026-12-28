// Datos ficticios; no se abre WhatsApp ni se contacta ningún servicio real.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document,el=id=>d.getElementById(id);w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.confirm=()=>true;
const date=new Date(2025,11,2).getTime();
const client={id:'a',nombre:'Ana',saldo:49.75,comision:0,whatsapp:'5351234567'};
const op={id:'t1',clienteId:'a',monto:50.25,saldoAntes:100,fecha:date,numeroOp:1,tipoDestino:'tarjeta',numeroDestino:'9234XXXXXXXX1111',referenciaBpa:'T123TEST',smsBpaId:'sms1'};
let original='Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nOrdenante: 9212XXXXXXXX2222\nMonto: 50.25 CUP\nNro. Transaccion: T123TEST\nSaldo restante: CR 900.00 CUP';
let wait=null, selects=[], failSms=false;
const snapshot={payload:{clientes:[client],recibos:[],transferencias:[op],finanzas:[]},revision:1};
const session={user:{id:'user-test',email:'test@example.invalid',user_metadata:{username:'Prueba'}}};
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const filters={};const q={select:fields=>{if(table==='gestor_sms_bpa')selects.push(fields);return q},eq:(k,v)=>{filters[k]=v;return q},order:()=>q,limit:async()=>({data:[],error:null}),maybeSingle:async()=>{if(table==='gestor_sms_bpa'&&wait)await wait;if(table==='gestor_sms_bpa' && failSms)return {data:null,error:{message:'offline'}};return {data:table==='gestor_preferencias'?null:table==='gestor_sms_bpa'?{monto:50.25,texto_original:original}:structuredClone(snapshot),error:null}},upsert:async()=>({error:null})};return q},rpc:async()=>({data:{ok:true,revision:2},error:null}),functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
const js=[...d.querySelectorAll('script:not([src])')].pop().textContent.replace('    async function prepararWhatsappTransferencia(id, foco, grupo = false) {','    window.__estado=state; window.__preparar=prepararWhatsappTransferencia; window.__normalizar=normalizarWhatsappCliente; window.__normalizarGrupo=normalizarEnlaceGrupoWhatsapp;\n    async function prepararWhatsappTransferencia(id, foco, grupo = false) {');w.eval(js);
const tick=()=>new Promise(r=>setTimeout(r,80));
(async()=>{
 await tick();
 assert.equal(w.__normalizar('+53 (5123) 4567'),'5351234567');for(const bad of ['005351234567','123','+53x51234567','+1234567890123456'])assert.throws(()=>w.__normalizar(bad));
 d.querySelector('#bottomMenu [data-section=historial]').click();
 assert(d.querySelector('#listaHistorial [data-action=whatsapp-transfer]'));
 let b=d.querySelector('#listaHistorial [data-action=whatsapp-transfer]');b.click();await tick();
 assert(el('modalWhatsapp').classList.contains('open'));assert.match(el('destinoWhatsapp').textContent,/Ana\nWhatsApp: \+5351234567/);assert.match(el('estadoWhatsapp').textContent,/SMS BPA adaptado/);
 let message=el('mensajeWhatsapp').textContent;const expectedSms=message;assert.match(message,/Saldo Restante: 49\.75 CUP/);assert.match(message,/Saldo de Gestor/);assert(!message.includes('900.00'));assert(!message.includes('9212XXXXXXXX2222'));assert(el('abrirWhatsapp').getAttribute('href').startsWith('https://wa.me/5351234567?text='));assert.equal(decodeURIComponent(el('abrirWhatsapp').getAttribute('href').split('?text=')[1]),message);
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
 const group=d.querySelector('#listaHistorial [data-action=whatsapp-grupo]');assert(group);group.click();await tick();assert(el('modalWhatsapp').classList.contains('open'));assert.match(el('destinoWhatsapp').textContent,/elegí el grupo en WhatsApp/);assert.match(el('avisoWhatsapp').textContent,/Todos sus integrantes/);assert.match(el('mensajeWhatsapp').textContent,/^Banco Popular de Ahorro:/);assert.equal(el('mensajeWhatsapp').textContent,expectedSms);assert.match(el('mensajeWhatsapp').textContent,/Saldo Restante: 49\.75 CUP/);assert(!el('mensajeWhatsapp').textContent.includes('900.00'));assert(el('abrirWhatsapp').getAttribute('href').startsWith('https://wa.me/?text='));
 const ge=new w.MouseEvent('click',{bubbles:true,cancelable:true});w.__estado.transferencias[0].saldoAntes=101;el('abrirWhatsapp').dispatchEvent(ge);assert(ge.defaultPrevented);assert(!el('modalWhatsapp').classList.contains('open'));w.__estado.transferencias[0].saldoAntes=100;
 // Enviar a grupo durante una consulta cancelada no abre un enlace obsoleto.
 let releaseGroup;wait=new Promise(r=>releaseGroup=r);const late=w.__preparar('t1',group,true);el('cancelarWhatsapp').click();releaseGroup();await late;assert(!el('abrirWhatsapp').hasAttribute('href'));wait=null;

 // Los comprobantes de monedero también se adaptan sin copiar el saldo bancario.
 const backupOp=structuredClone(w.__estado.transferencias[0]), backupOriginal=original;
 Object.assign(w.__estado.transferencias[0],{tipoDestino:'monedero',numeroDestino:'5350002222',referenciaBpa:'BR000TEST',idMonederoBpa:'TMW000TEST'});
 original='Banco Popular de Ahorro: La recarga de la cuenta CUP se realizo con exito.\nmovil del monedero recargado:5350002222\nImporte Recargado:50.25 CUP.\nId Monedero: TMW000TEST.\nId Transaccion: BR000TEST\nSaldo Restante: 900.00 CUP.';
 await w.__preparar('t1',group,true);assert.match(el('mensajeWhatsapp').textContent,/Id Monedero: TMW000TEST/);assert.match(el('mensajeWhatsapp').textContent,/Saldo Restante: 49\.75 CUP/);assert.doesNotMatch(el('mensajeWhatsapp').textContent,/900\.00|Resumen/);el('cancelarWhatsapp').click();
 w.__estado.transferencias[0]=backupOp;original=backupOriginal;
 // Un enlace de invitación ficticio no se usa hasta que el usuario copie y pulse Abrir grupo.
 // Un original íntegro usa el mismo texto seguro tanto al copiar como al compartir.
 let copiaComprobante='';Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copiaComprobante=value}}});d.querySelector('#listaHistorial [data-action=copy-transfer]').click();await tick();assert.equal(copiaComprobante,expectedSms);assert(!copiaComprobante.includes('Ordenante'));
 const link='https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV';
 assert.equal(w.__normalizarGrupo(link+'?mode=ac_t'),link);
 for(const bad of ['http://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV','https://chat.whatsapp.com.evil.invalid/ABCDEFGHIJKLMNOPQRSTUV','https://evil.invalid/chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV','javascript:alert(1)','https://chat.whatsapp.com/short','https://user@chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV','https://chat.whatsapp.com:8443/ABCDEFGHIJKLMNOPQRSTUV'])assert.throws(()=>w.__normalizarGrupo(bad));
 // Si el SMS está en la nube se consulta antes de permitir copiar o abrir el grupo.
 w.__estado.clientes[0].grupoWhatsapp=link;let navEvent;const checkNav=e=>{if(e.target===group){navEvent=e.defaultPrevented;e.preventDefault()}};d.addEventListener('click',checkNav);group.click();await tick();assert(navEvent);assert(el('modalWhatsapp').classList.contains('open'));assert(!el('copiarParaGrupo').hidden);assert(el('abrirWhatsapp').hidden);assert.match(el('mensajeWhatsapp').textContent,/La Transferencia fue completada/);assert(!el('mensajeWhatsapp').textContent.includes('Ordenante'));assert(!el('mensajeWhatsapp').textContent.includes('900.00'));assert.equal(el('mensajeWhatsapp').textContent,expectedSms);el('cancelarWhatsapp').click();
 failSms=true;group.click();await tick();assert.match(el('estadoWhatsapp').textContent,/Revisá la conexión/);assert(el('copiarParaGrupo').hidden && el('abrirWhatsapp').hidden);el('cancelarWhatsapp').click();failSms=false;
 Object.defineProperty(w.navigator,'onLine',{configurable:true,value:false});group.click();await tick();assert.match(el('estadoWhatsapp').textContent,/Revisá la conexión/);assert(el('copiarParaGrupo').hidden && el('abrirWhatsapp').hidden);el('cancelarWhatsapp').click();Object.defineProperty(w.navigator,'onLine',{configurable:true,value:true});
 let releaseSaved;wait=new Promise(resolve=>{releaseSaved=resolve});group.click();w.__estado.clientes[0].grupoWhatsapp='https://chat.whatsapp.com/ZYXWVUTSRQPONMLKJIHGFE';releaseSaved();await tick();assert(!el('modalWhatsapp').classList.contains('open'));assert(!el('abrirWhatsapp').hasAttribute('href'));wait=null;w.__estado.clientes[0].grupoWhatsapp=link;
 original+='\nClave: 123456';group.click();await tick();assert(navEvent);assert.match(el('estadoWhatsapp').textContent,/No hay un comprobante original seguro/);assert(el('copiarParaGrupo').hidden && el('abrirWhatsapp').hidden);assert.equal(el('mensajeWhatsapp').textContent,'');el('cancelarWhatsapp').click();original=original.replace('\nClave: 123456','');
 const savedSms=w.__estado.transferencias[0].smsBpaId;delete w.__estado.transferencias[0].smsBpaId;group.click();await tick();assert(navEvent);assert.match(el('estadoWhatsapp').textContent,/No hay un comprobante original seguro/);assert(el('copiarParaGrupo').hidden && el('abrirWhatsapp').hidden);el('cancelarWhatsapp').click();w.__estado.transferencias[0].smsBpaId=savedSms;
 d.removeEventListener('click',checkNav);
 // La plantilla local permite copiar y abrir el grupo en el mismo gesto.
 w.__estado.transferencias[0].plantillaBpa=original.replace(/Ordenante:[^\n]*\n/,'').replace('Saldo restante: CR 900.00 CUP','[SALDO DE GESTOR]');

 let directCopy='',review='', observed=null;
 w.confirm=msg=>{review=msg;return true};
 d.execCommand=command=>{assert.equal(command,'copy');directCopy=[...d.querySelectorAll('textarea')].find(x=>x.style.left==='-9999px').value;return true};
 d.addEventListener('click',e=>{if(e.target===group){observed={prevented:e.defaultPrevented,href:group.getAttribute('href')};e.preventDefault()}});
 group.click();assert.equal(observed.prevented,false);assert.equal(observed.href,link);assert.match(review,/no el SMS bancario original/);assert.match(review,/todos sus integrantes/);assert.match(directCopy,/Saldo Restante: 49\.75 CUP/);assert.match(directCopy,/^Banco Popular de Ahorro:/);assert.doesNotMatch(directCopy,/Resumen|Cliente:/);assert.equal(directCopy,expectedSms);assert.match(directCopy,/Saldo de Gestor/);assert(!directCopy.includes('900.00'));assert(!directCopy.includes('9212XXXXXXXX2222'));assert(!el('modalWhatsapp').classList.contains('open'));
 // Cancelar no navega ni copia. La revisión no autoriza un grupo o saldo que cambió.
 directCopy='';w.confirm=()=>false;group.click();assert(observed.prevented);assert.equal(directCopy,'');
 w.confirm=()=>{w.__estado.transferencias[0].monto=51;return true};group.click();assert(observed.prevented);assert.equal(directCopy,'');w.__estado.transferencias[0].monto=50.25;
 w.confirm=()=>true;d.execCommand=()=>{w.__estado.clientes[0].grupoWhatsapp='https://chat.whatsapp.com/ZYXWVUTSRQPONMLKJIHGFE';return true};group.click();assert(observed.prevented);assert.match(el('toast').textContent,/portapapeles/);w.__estado.clientes[0].grupoWhatsapp=link;
 // Si el portapapeles sincrónico falla, no se navega y queda el flujo alternativo.
 d.execCommand=()=>false;group.click();assert(observed.prevented);await tick();assert(el('modalWhatsapp').classList.contains('open'));assert(!el('copiarParaGrupo').hidden);el('cancelarWhatsapp').click();
 let copied='';Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value}}});
 await w.__preparar('t1',group,true);assert(!el('copiarParaGrupo').hidden);assert(el('abrirWhatsapp').hidden);assert.match(el('avisoWhatsapp').textContent,/respondé a la orden/);assert.match(el('avisoWhatsapp').textContent,/Todos los integrantes/);assert(!el('destinoWhatsapp').textContent.includes(link));
 const expected=el('mensajeWhatsapp').textContent;el('copiarParaGrupo').click();await tick();assert.equal(copied,expected);assert(!copied.includes('900.00'));assert(!el('abrirWhatsapp').hidden);assert.equal(el('abrirWhatsapp').getAttribute('href'),link);assert(!el('abrirWhatsapp').getAttribute('href').includes('text='));assert.match(el('estadoCopiaGrupo').textContent,/respondé a la orden/);
 // Un cambio de enlace después de copiar invalida la navegación.
 w.__estado.clientes[0].grupoWhatsapp='https://chat.whatsapp.com/ZYXWVUTSRQPONMLKJIHGFE';const changed=new w.MouseEvent('click',{bubbles:true,cancelable:true});el('abrirWhatsapp').dispatchEvent(changed);assert(changed.defaultPrevented);assert(!el('abrirWhatsapp').hasAttribute('href'));
 // Portapapeles denegado ofrece copia manual, sin fingir que el texto se copió.
 w.__estado.clientes[0].grupoWhatsapp=link;w.navigator.clipboard.writeText=async()=>{throw Error('denied')};await w.__preparar('t1',group,true);el('copiarParaGrupo').click();await tick();assert(!el('copiaManualGrupo').hidden);assert(el('abrirWhatsapp').hidden);assert.equal(el('textoCopiaManualGrupo').value,el('mensajeWhatsapp').textContent);el('confirmarCopiaManualGrupo').click();assert(!el('abrirWhatsapp').hidden);assert(el('copiaManualGrupo').hidden);assert.equal(el('abrirWhatsapp').getAttribute('href'),link);el('cancelarWhatsapp').click();assert.equal(el('textoCopiaManualGrupo').value,'');
 // Si la operación cambia mientras se copia, no se habilita el enlace.
 let releaseCopy;w.navigator.clipboard.writeText=()=>new Promise(r=>releaseCopy=r);await w.__preparar('t1',group,true);el('copiarParaGrupo').click();w.__estado.transferencias[0].monto=52;releaseCopy();await tick();assert(!el('modalWhatsapp').classList.contains('open'));assert(!el('abrirWhatsapp').hasAttribute('href'));w.__estado.transferencias[0].monto=50.25;
 // Una copia resuelta después de cancelar no abre el grupo.
 let releaseCopyCancel;w.navigator.clipboard.writeText=()=>new Promise(r=>releaseCopyCancel=r);await w.__preparar('t1',group,true);el('copiarParaGrupo').click();el('cancelarWhatsapp').click();releaseCopyCancel();await tick();assert(!el('abrirWhatsapp').hasAttribute('href'));
 w.__estado.clientes[0].grupoWhatsapp='https://evil.invalid/';await w.__preparar('t1',group,true);assert(!el('modalWhatsapp').classList.contains('open'));assert.match(el('toast').textContent,/enlace de invitación/);delete w.__estado.clientes[0].grupoWhatsapp;

 // El número se añade, se edita y se quita sin afectar los clientes legados.
 d.querySelector('#bottomMenu [data-section=clientes]').click();el('clienteNombre').value='Nueva';el('clienteWhatsapp').value='+53 5123 4567';el('clienteGrupoWhatsapp').value=link+'?mode=ac_t';el('clienteComision').value='0';el('btnAgregarCliente').click();await tick();const created=w.__estado.clientes.find(c=>c.nombre==='Nueva');assert.equal(created.whatsapp,'5351234567');assert.equal(created.grupoWhatsapp,link);
 const cached=JSON.parse(w.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_user-test'));assert.equal(cached.clientes.find(c=>c.id===created.id).grupoWhatsapp,link);
 const edit=d.querySelector(`[data-action="edit-cliente"][data-id="${created.id}"]`);assert(edit);edit.click();assert.equal(el('mcWhatsapp').value,'5351234567');assert.equal(el('mcGrupoWhatsapp').value,link);const otro='https://chat.whatsapp.com/ZYXWVUTSRQPONMLKJIHGFE';created.grupoWhatsapp=otro;el('mcGrupoWhatsapp').value='';el('mcGuardar').click();assert.equal(created.grupoWhatsapp,otro);assert.match(el('toast').textContent,/enlace del grupo cambió/);el('mcCancelar').click();
 edit.click();el('mcWhatsapp').value='';el('mcGrupoWhatsapp').value='';el('mcGuardar').click();assert(!('whatsapp' in created));assert(!('grupoWhatsapp' in created));
 assert(selects.includes('texto_original,monto'));console.log('OK: WhatsApp, grupo, portapapeles, SMS adaptado y cambios concurrentes');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
