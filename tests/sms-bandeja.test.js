const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;w.console={log(){},warn(){},error(){}};w.confirm=()=>true;w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};
const session={user:{id:'sms-inbox-test',email:'test@example.invalid',user_metadata:{username:'Test'}}};
let snapshot={payload:{clientes:[{id:'c1',nombre:'Ana',saldo:100,comision:0}],recibos:[],transferencias:[],finanzas:[]},revision:1};
let inbox=[{id:'f1',fecha:'2025-12-02',monto:50.25,destino:'1111',estado:'pendiente'}], mode='success', rpcCalls=0;
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:inbox.filter(i=>i.estado==='pendiente'),error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:JSON.parse(JSON.stringify(snapshot)),error:null}),upsert:async()=>({error:null})};return q},rpc:async(name,args)=>{if(name==='gestor_registrar_sms_bpa'){rpcCalls++;if(mode==='conflict')return {data:{ok:false,error:'conflicto'},error:null};if(mode==='error')return {error:new Error('network')};snapshot={payload:args.p_payload,revision:snapshot.revision+1};inbox[0].estado='registrado';return {data:{ok:true,revision:snapshot.revision},error:null};}return {data:{ok:true,revision:2},error:null}},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const tick=()=>new Promise(r=>setTimeout(r,70));
(async()=>{
 await tick();d.getElementById('cargarSmsPendientes').click();await tick();
 assert.match(d.getElementById('listaSmsPendientes').textContent,/50\.25 CUP.*1111/);
 let button=d.querySelector('#listaSmsPendientes button'),select=d.querySelector('#listaSmsPendientes select');button.click();await tick();assert.equal(rpcCalls,0);
 select.value='c1';mode='error';button.click();await tick();assert.equal(rpcCalls,1);assert.equal(snapshot.payload.transferencias.length,0);assert.equal(inbox[0].estado,'pendiente');
 mode='success';button.click();await tick();assert.equal(rpcCalls,2);assert.equal(snapshot.payload.transferencias.length,1);assert.equal(snapshot.payload.transferencias[0].smsBpaId,'f1');assert.equal(snapshot.payload.transferencias[0].numeroDestino,'••••1111');assert.equal(snapshot.payload.clientes[0].saldo,49.75);assert.equal(inbox[0].estado,'registrado');assert.match(d.getElementById('estadoSmsPendientes').textContent,/No hay/);
 d.getElementById('cargarSmsPendientes').click();await tick();assert.equal(d.querySelectorAll('#listaSmsPendientes button').length,0);
 console.log('OK: bandeja BPA asigna solo tras revisión y mantiene pendientes ante fallos');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
