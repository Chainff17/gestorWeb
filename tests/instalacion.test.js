// Simula la interacción de instalación; no sustituye una prueba en un teléfono real.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const instancias=[];
function entorno(standalone=false) {
 const dom=new JSDOM(html,{url:'https://example.com/gestorWeb/',runScripts:'outside-only',pretendToBeVisual:true});
 instancias.push(dom);const w=dom.window,d=w.document;
 w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};w.XLSX={};
 w.matchMedia=()=>({matches:standalone,addEventListener(){},removeEventListener(){}});
 w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}})}})};
 w.localStorage.setItem('datos-personales-sinteticos','no-modificar');
 w.eval([...d.querySelectorAll('script:not([src])')].pop().textContent);
 return {dom,w,d};
}
const click=(d,id)=>d.getElementById(id).click();
const tick=()=>new Promise(r=>setTimeout(r,0));
(async()=>{
 let {dom,w,d}=entorno();
 assert(d.getElementById('btnInstalarAuth'));assert(d.getElementById('btnInstalarMenu'));assert(d.getElementById('btnInstalarApp'));
 click(d,'btnInstalarAuth');assert(d.getElementById('modalInstalacion').classList.contains('open'));
 assert(d.getElementById('instalarAhora').hidden);assert.match(d.getElementById('instruccionesInstalacion').textContent,/Android.*Chrome/s);assert.match(d.getElementById('instruccionesInstalacion').textContent,/iPhone.*Safari/s);
 assert.match(d.getElementById('modalInstalacion').textContent,/no instala ni sustituye la aplicación auxiliar/);
 click(d,'cerrarInstalacion');assert(!d.getElementById('modalInstalacion').classList.contains('open'));assert.equal(d.activeElement.id,'btnInstalarAuth');
 let calls=0;const prompt=new w.Event('beforeinstallprompt',{cancelable:true});prompt.prompt=async()=>{calls++;return {outcome:'dismissed'}};w.dispatchEvent(prompt);assert(prompt.defaultPrevented);assert.equal(calls,0);
 click(d,'btnInstalarAuth');assert(!d.getElementById('instalarAhora').hidden);assert.equal(d.activeElement.id,'instalarAhora');click(d,'instalarAhora');await tick();
 assert.equal(calls,1);assert(d.getElementById('instalarAhora').hidden);assert.match(d.getElementById('estadoInstalacion').textContent,/canceló/);click(d,'instalarAhora');assert.equal(calls,1);
 let accepted=0;const second=new w.Event('beforeinstallprompt',{cancelable:true});second.prompt=async()=>{accepted++;return {outcome:'accepted'}};w.dispatchEvent(second);click(d,'instalarAhora');await tick();assert.equal(accepted,1);
 assert.match(d.getElementById('estadoInstalacion').textContent,/indicaciones del navegador/);w.dispatchEvent(new w.Event('appinstalled'));assert.match(d.getElementById('estadoInstalacion').textContent,/instalación terminó/);assert(d.getElementById('instalarAhora').hidden);
 d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert(!d.getElementById('modalInstalacion').classList.contains('open'));
 assert.equal(w.localStorage.getItem('datos-personales-sinteticos'),'no-modificar');dom.window.close();
 ({dom,w,d}=entorno(true));click(d,'btnInstalarAuth');assert.match(d.getElementById('estadoInstalacion').textContent,/ya está abierto/);assert(d.getElementById('instalarAhora').hidden);assert(d.getElementById('instruccionesInstalacion').hidden);dom.window.close();
 ({dom,w,d}=entorno());const falla=new w.Event('beforeinstallprompt',{cancelable:true});falla.prompt=async()=>{throw new Error('rechazado')};w.dispatchEvent(falla);click(d,'btnInstalarAuth');click(d,'instalarAhora');await tick();assert.match(d.getElementById('estadoInstalacion').textContent,/No se pudo abrir/);assert(!d.getElementById('instruccionesInstalacion').hidden);dom.window.close();
 console.log('OK: instalación PWA, alternativas, cancelación y protección de datos');
})().catch(e=>{for(const dom of instancias) dom.window.close();console.error(e);process.exitCode=1});
