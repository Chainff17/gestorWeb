// Los ejemplos son inventados; el análisis no registra operaciones ni guarda el SMS.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}}; w.HTMLCanvasElement.prototype.getContext=()=>({}); w.Chart=class{destroy(){}}; w.XLSX={};
const session={user:{id:'sms-test',email:'test@example.invalid',user_metadata:{username:'Test'}}};
let snapshot={payload:{clientes:[],recibos:[],transferencias:[],finanzas:[]},revision:1};
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:snapshot,error:null}),upsert:async()=>({error:null})};return q},rpc:async()=>({data:{ok:true,revision:2},error:null}),functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const sms='Banco Popular de Ahorro:  La Transferencia fue completada.\n\n Fecha: 2/12/2025\n\n Beneficiario: 9234XXXXXXXX1111\n\n Ordenante: 9212XXXXXXXX2222\n\n Monto: 50.25 CUP\n\n Nro. Transaccion: T123TEST\n\n Saldo restante: CR 900.00 CUP';
const set=v=>{d.getElementById('smsBpa').value=v;d.getElementById('smsBpa').dispatchEvent(new w.Event('input',{bubbles:true}));};
const review=()=>d.getElementById('analizarSmsBpa').click();
(async()=>{
 await new Promise(r=>setTimeout(r,100));
 const before=w.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_sms-test');
 set(sms);review();
 assert(!d.getElementById('usarSmsBpa').hidden);
 assert.match(d.getElementById('resultadoSmsBpa').textContent,/50\.25 CUP.*2025-12-02.*1111/);
 assert(!d.getElementById('resultadoSmsBpa').textContent.includes('2222'));
 assert(!d.getElementById('resultadoSmsBpa').textContent.includes('T123TEST'));
 assert.equal(w.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_sms-test'),before);
 d.getElementById('usarSmsBpa').click();
 assert.equal(d.getElementById('transferirMonto').value,'50.25'); assert.equal(d.getElementById('transferirFecha').value,'2025-12-02'); assert.equal(d.getElementById('referenciaTransferencia').value,'T123TEST');
 assert.equal(d.getElementById('smsBpa').value,''); assert.equal(w.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_sms-test'),before);
 for(const bad of [sms.replace('completada','rechazada'),sms.replace('2/12/2025','31/2/2025'),sms.replace('50.25 CUP','0.00 CUP'),sms+'\nMonto: 1.00 CUP',sms+'\nMonto: incorrecto',sms.replace('CUP','USD'),sms.replace('T123TEST','')]){set(bad);review();assert(d.getElementById('usarSmsBpa').hidden,`rejected: ${bad}`);}
 set(sms);review();set(sms.replace('50.25','51.25'));assert(d.getElementById('usarSmsBpa').hidden);
 console.log('OK: revisión manual de SMS BPA sin guardar ni registrar'); dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
