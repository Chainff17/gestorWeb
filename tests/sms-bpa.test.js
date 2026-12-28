// Los ejemplos son inventados; el análisis no registra operaciones ni guarda el SMS.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}}; w.HTMLCanvasElement.prototype.getContext=()=>({}); w.Chart=class{destroy(){}}; w.XLSX={};
const session={user:{id:'sms-test',email:'test@example.invalid',user_metadata:{username:'Test'}}};
let snapshot={payload:{clientes:[],recibos:[],transferencias:[],finanzas:[]},revision:1};
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:snapshot,error:null}),upsert:async()=>({error:null})};return q},rpc:async()=>({data:{ok:true,revision:2},error:null}),functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent.replace('    function analizarSmsBpa(texto) {','    window.__analizarSmsBpa = analizarSmsBpa;\n    function analizarSmsBpa(texto) {'));
const sms='Banco Popular de Ahorro:  La Transferencia fue completada.\n\n Fecha: 2/12/2025\n\n Beneficiario: 9234XXXXXXXX1111\n\n Ordenante: 9212XXXXXXXX2222\n\n Monto: 50.25 CUP\n\n Nro. Transaccion: T123TEST\n\n Saldo restante: CR 900.00 CUP';
(async()=>{
 await new Promise(r=>setTimeout(r,100));
 assert.equal(d.getElementById('smsBpa'),null);
 assert.equal(d.getElementById('referenciaTransferencia'),null);
 const result=w.__analizarSmsBpa(sms);
 assert.equal(result.monto,50.25); assert.equal(result.fecha,'2025-12-02'); assert.equal(result.referencia,'T123TEST');
 for(const bad of [sms.replace('completada','rechazada'),sms.replace('2/12/2025','31/2/2025'),sms.replace('50.25 CUP','0.00 CUP'),sms+'\nMonto: 1.00 CUP',sms+'\nMonto: incorrecto',sms.replace('CUP','USD'),sms.replace('T123TEST','')]) assert.throws(()=>w.__analizarSmsBpa(bad));
 console.log('OK: parser BPA usado en comprobantes, sin formulario redundante'); dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
