const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const events={},store=new Map(), cache={put:async(k,v)=>{store.set(k,v)},add:async()=>{}};
let offline=false,status=200;
const ctx={URL,Promise,self:{location:{origin:'https://example.test'},addEventListener:(k,f)=>events[k]=f,skipWaiting(){},clients:{claim(){}}},caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{},match:async k=>store.get(k)},fetch:async req=>{if(offline)throw Error('offline');return {ok:status===200,status,clone(){return {cached:req.url}}};}};
vm.runInNewContext(fs.readFileSync('sw.js','utf8'),ctx);
async function nav(url){let response;events.fetch({request:{url,method:'GET',mode:'navigate'},respondWith:p=>{response=p}});const r=await response;await new Promise(resolve=>setImmediate(resolve));return r;}
(async()=>{
 await nav('https://example.test/gestorWeb/index.html');await nav('https://example.test/gestorWeb/cliente.html');
 assert.equal(store.get('./index.html').cached,'https://example.test/gestorWeb/index.html');assert.equal(store.get('./cliente.html').cached,'https://example.test/gestorWeb/cliente.html');
 status=404;await nav('https://example.test/gestorWeb/cliente.html');assert.equal(store.get('./cliente.html').cached,'https://example.test/gestorWeb/cliente.html');
 offline=true;assert.equal((await nav('https://example.test/gestorWeb/cliente.html')).cached,'https://example.test/gestorWeb/cliente.html');assert.equal((await nav('https://example.test/gestorWeb/index.html')).cached,'https://example.test/gestorWeb/index.html');
 console.log('OK: cachés independientes para portal y administración');
})().catch(e=>{console.error(e);process.exitCode=1});
