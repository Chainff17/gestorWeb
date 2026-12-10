const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let source=fs.readFileSync('supabase/functions/activar-cuenta-cliente/index.ts','utf8').replace(/^import .+;\n/gm,'').replace('status: number, message: string','status, message').replace('req: Request','req').replace('body: any','body');
let handler,mode='ok',calls=[]; const ORIGIN='https://chainff17.github.io';
function createClient(_url,key,opts){
 if(key==='service') return {rpc:async(name,args)=>{calls.push(['service',name,args]);if(name==='gestor_hash_inicial_cliente')return {data:'stored-hash',error:null};if(name==='gestor_hash_actual_cliente')return {data:mode==='changedrace'?'other-hash':'new-hash',error:null};if(name==='gestor_activar_cuenta_cliente')return {data:mode!=='race',error:null};throw Error('unexpected');}};
 if(opts.global)return {auth:{getUser:async()=>mode==='auth'?{data:{user:null},error:{}}:{data:{user:{id:'client',email:'client@example.invalid'}},error:null}},rpc:async()=>({data:mode==='revoked'?'revocado':'pendiente',error:null})};
 return {auth:{signInWithPassword:async()=>{calls.push(['signin']);return mode==='badpass'?{data:{user:null},error:{}}:{data:{user:{id:'client'}},error:null}},updateUser:async arg=>{calls.push(['update',arg]);return {error:null}}}};
}
const env={SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service'};
const compare=async(password,hash)=>{return hash==='stored-hash' ? password==='igual-temporal' : hash==='new-hash' && password==='nueva-segura-123';};
vm.runInNewContext(source,{createClient,compare,Request,Response,JSON,RegExp,TextEncoder,Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn;}}});
function req(body,origin=ORIGIN){return new Request('https://fn.invalid',{method:'POST',headers:{origin,authorization:'Bearer token','content-type':'application/json'},body:JSON.stringify(body)});}
(async()=>{
 let r=await handler(req({actual:'actual',nueva:'nueva-segura-123'},'https://evil.invalid'));assert.equal(r.status,403);
 r=await handler(req({actual:'igual-temporal',nueva:'igual-temporal'}));assert.equal(r.status,400);
 r=await handler(req({actual:'actual',nueva:'á'.repeat(37)}));assert.equal(r.status,400);assert.equal(calls.length,0);
 mode='revoked';r=await handler(req({actual:'actual',nueva:'nueva-segura-123'}));assert.equal(r.status,403);assert.equal(calls.length,0);
 mode='badpass';r=await handler(req({actual:'incorrecta',nueva:'nueva-segura-123'}));assert.equal(r.status,403);calls=[];
 mode='ok';r=await handler(req({actual:'otra-actual',nueva:'igual-temporal'}));assert.equal(r.status,400);assert(!calls.some(c=>c[0]==='update'));calls=[];
 r=await handler(req({actual:'temporal-123',nueva:'nueva-segura-123'}));let text=await r.text();assert.equal(r.status,200);assert(!text.includes('nueva-segura-123'));assert(!text.includes('stored-hash'));assert.deepEqual(calls.map(c=>c[0]),['signin','service','update','service','service']);calls=[];
 mode='changedrace';r=await handler(req({actual:'temporal-123',nueva:'nueva-segura-123'}));assert.equal(r.status,503);
 mode='race';r=await handler(req({actual:'temporal-123',nueva:'nueva-segura-123'}));assert.equal(r.status,503);
 console.log('OK: activación requiere clave actual y nueva distinta; revocación concurrente falla de forma segura');
})().catch(e=>{console.error(e);process.exitCode=1});
