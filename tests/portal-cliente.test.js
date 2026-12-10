const {JSDOM} = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
 const html=fs.readFileSync(path.join(__dirname,'../cliente.html'),'utf8');
 const script=fs.readFileSync(path.join(__dirname,'../portal-cliente.js'),'utf8');
 const dom=new JSDOM(html,{url:'https://example.invalid/cliente.html',runScripts:'outside-only'});
 const w=dom.window,d=w.document; let estado='pendiente', changed=false, listener, fail=false, requests=[], projection={nombre:'<img src=x onerror=alert(1)>',saldo:150.25,movimientos:[{tipo:'recibo',fecha:1700000000000,monto:100,neto:95},{tipo:'transferencia',fecha:null,monto:20}]};
 const user={id:'customer-a'};
 const sb={functions:{invoke:async(name,args)=>{assert.equal(name,'activar-cuenta-cliente'); assert.equal(args.body.actual,'temp'); assert.equal(args.body.nueva,'nueva-clave-segura'); changed=true; estado='activo'; return {data:{ok:true},error:null};}},auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:fn=>{listener=fn;},signInWithPassword:async()=>({data:{session:{user}},error:null}),updateUser:async()=>{changed=true;return {error:null};},signOut:async()=>{if(listener)listener('SIGNED_OUT',null);}},rpc:async name=>{
   requests.push(name); if(fail)return {error:{message:'network'}};
   if(name==='gestor_estado_cuenta_cliente')return {data:estado,error:null};
   if(name==='gestor_activar_cuenta_cliente'){ if(changed){estado='activo'; return {data:true,error:null};} return {data:false,error:null}; }
   if(name==='gestor_portal_cliente')return {data:projection,error:null};
   throw Error('RPC inesperada: '+name);
 }};
 w.TextEncoder=TextEncoder; w.supabase={createClient:()=>sb}; w.eval(script);
 const tick=()=>new Promise(r=>setTimeout(r,20)); await tick();
 assert.equal(d.getElementById('acceso').hidden,false);
 d.getElementById('correo').value='a@example.invalid';d.getElementById('clave').value='temp';
 d.getElementById('formAcceso').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); await tick();
 assert.equal(d.getElementById('clave').value,''); assert.equal(d.getElementById('cambiarClave').hidden,false); assert(!requests.includes('gestor_portal_cliente'));
 d.getElementById('claveActual').value='temp';d.getElementById('nuevaClave').value='nueva-clave-segura';d.getElementById('confirmarClave').value='nueva-clave-segura';
 d.getElementById('formClave').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(d.getElementById('cuenta').hidden,false); assert.equal(d.getElementById('nuevaClave').value,'');
 assert(d.getElementById('saldo').textContent.includes('150,25')); assert.equal(d.querySelectorAll('.mov').length,2);
 assert(d.getElementById('listaMovimientos').textContent.includes('Fecha no disponible'));
 assert.equal(d.getElementById('saludo').querySelector('img'),null); assert(d.getElementById('saludo').textContent.includes('<img'));
 assert.deepEqual([...new Set(requests)].sort(),['gestor_estado_cuenta_cliente','gestor_portal_cliente'].sort());
 projection={nombre:'Ana',recientes:[{tipo:'transferencia',fecha:1700000000000,monto:10}]};d.getElementById('actualizar').click();await tick();
 assert.equal(d.getElementById('vistaSaldo').hidden,true);assert.equal(d.getElementById('saldo').textContent,'—');assert.equal(d.getElementById('vistaHistorial').hidden,true);assert.equal(d.getElementById('listaMovimientos').children.length,0);assert.equal(d.getElementById('vistaRecientes').hidden,false);assert.equal(d.getElementById('listaRecientes').children.length,1);
 projection={nombre:'Ana'};d.getElementById('actualizar').click();await tick();assert.equal(d.getElementById('sinPermisos').hidden,false);assert.equal(d.getElementById('vistaRecientes').hidden,true);assert.equal(d.getElementById('listaRecientes').children.length,0);
 fail=true;d.getElementById('actualizar').click();await tick();assert.equal(d.getElementById('cuenta').hidden,true);assert.equal(d.getElementById('reintentar').hidden,false);assert.equal(d.getElementById('listaMovimientos').children.length,0);
 fail=false;estado='revocado';d.getElementById('reintentar').click();await tick();assert(d.getElementById('mensaje').textContent.includes('no está disponible'));assert.equal(d.getElementById('cuenta').hidden,true);
 d.getElementById('salir').click();await tick();assert.equal(d.getElementById('acceso').hidden,false);assert.equal(d.getElementById('saldo').textContent,'—');
 w.close();console.log('OK: portal de consulta, activación, aislamiento visual, fallos y revocación');
})().catch(e=>{console.error(e);process.exitCode=1});
