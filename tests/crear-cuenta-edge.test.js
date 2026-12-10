const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let source=fs.readFileSync('supabase/functions/crear-cuenta-cliente/index.ts','utf8').replace(/^import .+;\n/m,'').replace('status: number, message: string','status, message').replace('req: Request','req').replace('input: any','input').replace('reserva: string | null','reserva');
const ORIGIN='https://chainff17.github.io';let handler,calls=[],caseName='ok';
function createClient(_url,key){if(key==='anon')return {auth:{getUser:async()=>caseName==='auth'?{data:{user:null},error:{}}:{data:{user:{id:'owner'}},error:null}},rpc:async(name,args)=>{calls.push(['caller',name,args]);return caseName==='reserve'?{error:{},data:null}:{error:null,data:'reservation'};}};
 return {auth:{admin:{createUser:async args=>{calls.push(['create',args]);if(caseName==='duplicate')return {error:{},data:{user:null}};return {error:null,data:{user:{id:'new-client'}}};}}},rpc:async(name,args)=>{calls.push(['admin',name,args]);return {error:caseName==='complete' && name==='gestor_completar_acceso_cliente'?{}:null};}};}
const env={SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'secret-do-not-return'};
vm.runInNewContext(source,{createClient,Request,Response,JSON,RegExp,TextEncoder,Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn;}}});
function req(body,origin=ORIGIN,authorization='Bearer token'){return new Request('https://fn.invalid',{method:'POST',headers:{origin,authorization,'content-type':'application/json'},body:JSON.stringify(body)});}
const input={clienteId:'c1',revision:1,email:'client@example.invalid',password:'temporaria-123'};
(async()=>{
 let r=await handler(req(input,'https://evil.invalid'));assert.equal(r.status,403);assert.equal(calls.length,0);
 r=await handler(req({...input,password:'short'}));assert.equal(r.status,400);assert.equal(calls.length,0);
 r=await handler(req({...input,password:'á'.repeat(37)}));assert.equal(r.status,400);assert.equal(calls.length,0);
 caseName='auth';r=await handler(req(input));assert.equal(r.status,401);assert.equal(calls.length,0);
 caseName='reserve';r=await handler(req(input));assert.equal(r.status,409);assert.equal(calls.length,1);calls=[];
 caseName='ok';r=await handler(req(input));let response=await r.text();assert.equal(r.status,200);assert(!response.includes(input.password));assert(!response.includes(env.SUPABASE_SERVICE_ROLE_KEY));assert.equal(calls[0][1],'gestor_reservar_acceso_cliente');assert.equal(calls[1][1].email_confirm,true);assert.equal(calls[1][1].app_metadata.gestor_cliente,true);assert.equal(calls[2][1],'gestor_completar_acceso_cliente');calls=[];
 caseName='duplicate';r=await handler(req(input));assert.equal(r.status,409);assert.equal(calls[2][1],'gestor_cancelar_reserva_cliente');calls=[];
 caseName='complete';r=await handler(req(input));response=await r.text();assert.equal(r.status,500);assert.match(response,/sin vincular/);assert(!response.includes(input.password));assert(!response.includes(env.SUPABASE_SERVICE_ROLE_KEY));
 console.log('OK: función de creación valida origen, sesión, reserva y no devuelve secretos');
})().catch(e=>{console.error(e);process.exitCode=1});
