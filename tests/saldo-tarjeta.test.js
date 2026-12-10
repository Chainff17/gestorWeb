const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const snapshot={payload:{clientes:[{id:'a',nombre:'Ana',saldo:100.10,comision:0},{id:'b',nombre:'Luis',saldo:-20.05,comision:0,archivado:true}],recibos:[],transferencias:[],finanzas:[]},revision:1};
let tablas=[],rpcs=[],authChange,realtime;
const tick=()=>new Promise(r=>setTimeout(r,50));
const dom=new JSDOM(html,{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
w.console={log(){},warn(){},error(){}};w.confirm=()=>true;w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};
const session={user:{id:'prueba',email:'test@example.invalid',user_metadata:{username:'Test'}}};
w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{authChange=fn;return {data:{subscription:{unsubscribe(){}}}}},getSession:async()=>({data:{session}})},from:table=>{
 tablas.push(table);const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:[],error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?null:structuredClone(snapshot),error:null}),upsert:async()=>({error:null}),insert:async()=>({error:null}),then:resolve=>resolve({count:0,error:null})};return q},
 rpc:async(name)=>{rpcs.push(name);return {data:{ok:true,revision:2},error:null}},functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(event,filter,fn){realtime=fn;return this},subscribe(){return this}}),removeChannel(){}})};
w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
const el=id=>d.getElementById(id), text=()=>el('resultadoSaldoTarjeta').textContent;
function input(v){el('nuevoSaldoTarjeta').value=v;el('nuevoSaldoTarjeta').dispatchEvent(new w.Event('input',{bubbles:true}))}
(async()=>{
 await tick();el('quickSaldo').click();await tick();assert.match(text(),/Ingresá el saldo/);
 const antes=JSON.stringify(snapshot),prevTablas=tablas.length,prevRpc=rpcs.length;
 let escrituras=[];const original=w.Storage.prototype.setItem;w.Storage.prototype.setItem=function(k,v){escrituras.push([k,v]);return original.call(this,k,v)};
 input('100,25');assert.match(text(),/80\.05.*20\.20.*supera/s);assert.equal(escrituras.length,0);assert.equal(tablas.length,prevTablas);assert.equal(rpcs.length,prevRpc);
 el('otroSaldoTarjeta').value='20,10';el('otroSaldoTarjeta').dispatchEvent(new w.Event('input'));assert.match(text(),/Suma introducida: \$120\.35.*40\.30/s);assert.equal(escrituras.length,0);el('otroSaldoTarjeta').value='';el('otroSaldoTarjeta').dispatchEvent(new w.Event('input'));
 input('80.05');assert.match(text(),/\$0\.00.*coinciden/);input('0');assert.match(text(),/\$-80\.05.*debajo/);input('-10.05');assert.match(text(),/\$-90\.10/);
 input('1.234');assert.match(text(),/importe válido/);input('');assert.match(text(),/Ingresá el saldo/);input('100,25');
 const remoto=structuredClone(snapshot.payload);remoto.clientes[0].saldo=110.10;realtime({new:{payload:remoto,revision:2}});assert.match(text(),/90\.05.*10\.20/s);
 Object.defineProperty(w.navigator,'onLine',{configurable:true,value:false});w.dispatchEvent(new w.Event('offline'));input('120');assert.match(text(),/29\.95.*no estar sincronizados/s);assert.equal(rpcs.length,prevRpc);assert(!tablas.includes('gestor_saldo_tarjeta_manual'));
 el('limpiarSaldoTarjeta').click();assert.equal(el('nuevoSaldoTarjeta').value,'');assert.match(text(),/Ingresá el saldo/);input('100');el('toggleSaldoInicio').click();assert.match(text(),/Saldos ocultos/);assert.equal(el('nuevoSaldoTarjeta').value,'');assert(el('nuevoSaldoTarjeta').disabled);
 el('toggleSaldoInicio').click();input('123');el('bottomMenu').querySelector('[data-section=inicio]').click();assert.equal(el('nuevoSaldoTarjeta').value,'');el('quickSaldo').click();assert.match(text(),/Ingresá el saldo/);
 input('456');w.dispatchEvent(new w.Event('pagehide'));assert.equal(el('nuevoSaldoTarjeta').value,'');input('789');await authChange('SIGNED_OUT',null);assert.equal(el('nuevoSaldoTarjeta').value,'');assert.doesNotMatch(text(),/789/);
 assert.equal(JSON.stringify(snapshot),antes);assert(!rpcs.includes('guardar_saldo_tarjeta_manual'));assert(!tablas.includes('gestor_saldo_tarjeta_manual'));
 console.log('OK: calculadora efímera, diferencia, privacidad y ausencia de registro');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
