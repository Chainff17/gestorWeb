const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const snapshot={payload:{clientes:[{id:'a',nombre:'Ana',saldo:100.10,comision:0},{id:'b',nombre:'Luis',saldo:-20.05,comision:0,archivado:true}],recibos:[],transferencias:[],finanzas:[]},revision:1};
let tarjeta=null,guardar=0,otrasRpc=0,fallarLectura=false,fallarEscritura=false,fallarDespues=false,esperarLectura=null;
const tick=()=>new Promise(r=>setTimeout(r,45));
function crear(){
 const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 w.console={log(){},warn(){},error(){}};w.confirm=()=>true;w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};let authChange, realtime;
 const session={user:{id:'prueba',email:'test@example.invalid',user_metadata:{username:'Test'}}};
 w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{authChange=fn;return {data:{subscription:{unsubscribe(){}}}}},getSession:async()=>({data:{session}})},from:table=>{
 const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:[],error:null}),maybeSingle:async()=>{
  if(table==='gestor_saldo_tarjeta_manual'){if(esperarLectura)return new Promise(resolve=>esperarLectura.resolve=resolve);return fallarLectura?{error:new Error('network')}:{data:tarjeta&&structuredClone(tarjeta),error:null}}
  return {data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null};},upsert:async()=>({error:null}),insert:async()=>({error:null}),then:resolve=>resolve({count:0,error:null})};return q},
 rpc:async(name,args)=>{if(name!=='guardar_saldo_tarjeta_manual'){otrasRpc++;return {data:{ok:true,revision:2},error:null}}
  guardar++;if(fallarEscritura) return {error:new Error('network')};if((tarjeta?tarjeta.revision:0)!==args.p_revision)return {data:{ok:false,error:'conflicto'},error:null};
  tarjeta={saldo:args.p_saldo,revision:args.p_revision+1,actualizado_en:'2025-12-05T12:00:00Z'};
  return fallarDespues?{error:new Error('sin respuesta')}:{data:{ok:true,...tarjeta},error:null};},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(event,filter,fn){realtime=fn;return this},subscribe(){return this}}),removeChannel(){}})};
 w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
 return {dom,w,d,salir:()=>authChange('SIGNED_OUT',null),ir:()=>d.getElementById('quickSaldo').click(),remoto:payload=>realtime({new:{payload,revision:2}})};
}
function input(x,v){x.d.getElementById('nuevoSaldoTarjeta').value=v}
function click(x,id){x.d.getElementById(id).click()}
function text(x,id){return x.d.getElementById(id).textContent}
(async()=>{
 let a=crear(),b=crear();try{
 await tick();a.ir();b.ir();await tick();assert.match(text(a,'resultadoSaldoTarjeta'),/Todavía no anotaste/);
 input(a,'abc');click(a,'guardarSaldoTarjeta');await tick();assert.equal(guardar,0);assert.match(text(a,'estadoSaldoTarjeta'),/importe válido/);
 input(a,'1.234');click(a,'guardarSaldoTarjeta');assert.equal(guardar,0);
 input(a,'100,25');click(a,'guardarSaldoTarjeta');await tick();assert.equal(tarjeta.saldo,100.25);assert.match(text(a,'resultadoSaldoTarjeta'),/100\.25.*80\.05.*20\.20/s);assert.equal(tarjeta.revision,1);
 assert.deepEqual(snapshot.payload.clientes.map(c=>c.saldo),[100.10,-20.05]);assert.equal(snapshot.payload.transferencias.length,0);assert.equal(otrasRpc,0);
 const rem=structuredClone(snapshot.payload);rem.clientes[0].saldo=110.10;a.remoto(rem);assert.match(text(a,'resultadoSaldoTarjeta'),/90\.05.*10\.20/s);assert.equal(tarjeta.saldo,100.25);a.remoto(structuredClone(snapshot.payload));
 input(b,'90');click(b,'guardarSaldoTarjeta');await tick();assert.equal(tarjeta.saldo,100.25);assert.match(text(b,'estadoSaldoTarjeta'),/otro dispositivo/);assert.equal(b.d.getElementById('nuevoSaldoTarjeta').value,'90');assert(b.d.getElementById('guardarSaldoTarjeta').disabled);
 click(b,'actualizarSaldoTarjeta');await tick();assert.match(text(b,'estadoSaldoTarjeta'),/Revisá/);click(b,'guardarSaldoTarjeta');await tick();assert.equal(tarjeta.saldo,90);assert.match(text(b,'resultadoSaldoTarjeta'),/9\.95/);
 click(a,'actualizarSaldoTarjeta');await tick();input(a,'0');click(a,'guardarSaldoTarjeta');await tick();assert.equal(tarjeta.saldo,0);assert.match(text(a,'resultadoSaldoTarjeta'),/\$-80\.05/);
 input(a,'-10.05');click(a,'guardarSaldoTarjeta');await tick();assert.match(text(a,'resultadoSaldoTarjeta'),/\$-90\.10/);
 input(a,'200');fallarDespues=true;click(a,'guardarSaldoTarjeta');await tick();fallarDespues=false;assert.equal(tarjeta.saldo,200);assert.match(text(a,'estadoSaldoTarjeta'),/No se pudo confirmar/);assert(a.d.getElementById('guardarSaldoTarjeta').disabled);click(a,'actualizarSaldoTarjeta');await tick();assert.match(text(a,'resultadoSaldoTarjeta'),/200\.00/);assert.equal(a.d.getElementById('nuevoSaldoTarjeta').value,'200');
 fallarLectura=true;click(a,'actualizarSaldoTarjeta');await tick();assert.match(text(a,'estadoSaldoTarjeta'),/No se pudo consultar/);assert(a.d.getElementById('guardarSaldoTarjeta').disabled);fallarLectura=false;
 click(a,'actualizarSaldoTarjeta');await tick();Object.defineProperty(a.w.navigator,'onLine',{configurable:true,value:false});input(a,'7');click(a,'guardarSaldoTarjeta');await tick();assert.equal(tarjeta.saldo,200);assert.match(text(a,'estadoSaldoTarjeta'),/Sin conexión/);assert.equal(a.d.getElementById('nuevoSaldoTarjeta').value,'7');Object.defineProperty(a.w.navigator,'onLine',{configurable:true,value:true});
 click(a,'actualizarSaldoTarjeta');await tick();click(a,'toggleSaldoInicio');assert.match(text(a,'resultadoSaldoTarjeta'),/Saldos ocultos/);assert.equal(a.d.getElementById('nuevoSaldoTarjeta').value,'');assert(a.d.getElementById('guardarSaldoTarjeta').disabled);
 click(a,'toggleSaldoInicio');await tick();assert.match(text(a,'resultadoSaldoTarjeta'),/200\.00/);
 esperarLectura={};click(a,'actualizarSaldoTarjeta');await tick();await a.salir();esperarLectura.resolve({data:tarjeta,error:null});esperarLectura=null;await tick();assert.doesNotMatch(text(a,'resultadoSaldoTarjeta'),/200\.00/);assert.equal(a.d.getElementById('nuevoSaldoTarjeta').value,'');
 console.log('OK: saldo de tarjeta, diferencia, privacidad, conflicto, errores y conservación de datos');
 }finally{a.dom.window.close();b.dom.window.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
