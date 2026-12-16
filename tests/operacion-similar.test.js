// Todas las identidades y operaciones de esta prueba son sintéticas.
const fs=require('node:fs'), assert=require('node:assert/strict'), {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window; w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};
w.eval([...w.document.querySelectorAll('script:not([src])')].pop().textContent.replace('    function operacionSimilarBancaria(op, candidato) {','    window.operacionSimilarBancaria = operacionSimilarBancaria;\n    function operacionSimilarBancaria(op, candidato) {'));
const fecha=new Date(2025,11,2).getTime();
const op={fecha,monto:10,referenciaBpa:'TX-1',tipoDestino:'tarjeta',numeroDestino:'9234123456781111',clienteId:'a',numeroOp:7};
const candidato={fecha:'2025-12-02',monto:'10.00',referencia:'TX-1',tipo:'tarjeta',beneficiario:'9234XXXXXXXX1111'};
const match=(o,c)=>w.operacionSimilarBancaria(o,c);
assert(match(op,candidato));
for(const cambio of [{fecha:'2025-12-03'},{monto:11},{referencia:'TX-2'},{beneficiario:'9235XXXXXXXX1111'},{beneficiario:'9234XXXXXXXX2222'},{tipo:'monedero'}]) assert(!match(op,{...candidato,...cambio}));
for(const cambio of [{referencia:null},{referencia:''},{beneficiario:null},{beneficiario:'1111'},{beneficiario:'••••1111'},{fecha:''},{monto:''}]) assert(!match(op,{...candidato,...cambio}));
assert(!match({...op,referenciaBpa:null,numeroOp:'TX-1'},candidato)); // numeroOp es interno, no la referencia bancaria
assert(!match({...op,numeroDestino:'••••1111'},candidato));
assert(match({...op,clienteId:'otro'},candidato)); // los cuatro datos son independientes del cliente elegido
assert(match({...op,numeroDestino:'9234xxxxxxxx1111'}, {...candidato,beneficiario:'9234********1111'}));
assert(!match(op,{...candidato,beneficiario:'9234999999991111'})); // dos tarjetas completas distintas
assert(match(op,{...candidato,beneficiario:'9234 1234 5678 1111'}));
const wallet={...op,tipoDestino:'monedero',numeroDestino:'5351234567'};
assert(match(wallet,{...candidato,tipo:'monedero',beneficiario:'51234567'}));
assert(!match(wallet,{...candidato,tipo:'monedero',beneficiario:'55234567'}));
assert(!match(wallet,{...candidato,tipo:'monedero',beneficiario:'4567'}));
assert(!match({...op,monto:null},candidato));
assert(!match({...op,fecha:'no-fecha'},candidato));
console.log('OK: coincidencia de cuatro campos, datos faltantes, tarjetas y monederos');dom.window.close();
