// Escenario sintético: saldos y clientes inventados, sin conexiones reales.
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:\/\/[^\"]+"><\/script>/g,'');
const dom=new JSDOM(html,{url:'https://example.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document, el=id=>d.getElementById(id), fecha=s=>new Date(s+'T12:00:00').getTime();
w.console={log(){},warn(){},error(){}};w.HTMLCanvasElement.prototype.getContext=()=>({});w.Chart=class{destroy(){}};
let payload={clientes:[{id:'a',nombre:'Ana',saldo:80,comision:0},{id:'b',nombre:'Beto',saldo:42,comision:0,archivado:true}],recibos:[{id:'r1',clienteId:'a',numeroOp:1,fecha:fecha('2025-01-03'),monto:100,comision:10,neto:90},{id:'r3',clienteId:'b',numeroOp:3,fecha:fecha('2025-01-02'),monto:30,comision:3,neto:27}],transferencias:[{id:'t2',clienteId:'b',numeroOp:2,fecha:fecha('2025-01-01'),monto:20,ajusteSaldo:-5,saldoAntes:35},{id:'t4',clienteId:'a',numeroOp:4,fecha:fecha('2025-01-04'),monto:30,ajusteSaldo:10,saldoAntes:110}],finanzas:[]};
const session={user:{id:'test',email:'test@example.invalid',user_metadata:{username:'Test'}}};
w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},from:table=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='gestor_preferencias'?null:{payload:structuredClone(payload),revision:1},error:null}),upsert:async()=>({error:null})};return q},rpc:async()=>({data:{ok:true,revision:2},error:null}),functions:{invoke:async()=>({data:{rates:[]},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
let sheet,pdf,csv;
w.XLSX={utils:{book_new:()=>({}),json_to_sheet:data=>{sheet=data;return {}},book_append_sheet(){}},write:()=>[]};
w.jspdf={jsPDF:class{constructor(){this.internal={pageSize:{getWidth:()=>297,getHeight:()=>210},getNumberOfPages:()=>1}} setFontSize(){} setTextColor(){} text(){} setPage(){} autoTable(v){pdf=v} save(){}}};
w.Blob=class{constructor(parts){this.parts=parts}};
let script=[...d.querySelectorAll('script:not([src])')].pop().textContent;
script=script.replace('    function descargarBlob(blob, nombre) {','    function descargarBlob(blob, nombre) { window.__download = {blob,nombre}; return;');
script=script.replace('    function saldosHistorial(clienteId) {','    window.__estado = state;\n    function saldosHistorial(clienteId) {');
w.eval(script);
const wait=()=>new Promise(r=>setTimeout(r,90));
const change=(id,value,event='change')=>{el(id).value=value;el(id).dispatchEvent(new w.Event(event,{bubbles:true}));};
const cards=()=>[...d.querySelectorAll('#listaHistorial .operacion-card')].map(x=>x.textContent.replace(/\s+/g,' '));
const find=n=>cards().find(x=>new RegExp('#'+n+'(?:\\s|$)').test(x));
(async()=>{
 await wait();d.querySelector('#bottomMenu [data-section=historial]').click();
 const before=JSON.stringify(w.__estado);
 assert.match(find(4),/Saldo general después: \$122\.00/);assert.match(find(3),/Saldo general después: \$142\.00/);assert.match(find(2),/Saldo general después: \$115\.00/);assert.match(find(1),/Saldo general después: \$140\.00/);
 assert.match(el('resumenHistorialFiltrado').textContent,/inferidos.*orden de registro/);
 // Filtros y orden visual nunca excluyen operaciones del cálculo.
 change('historialTipo','transferencia');assert.equal(cards().length,2);assert.match(find(2),/\$115\.00/);
 change('historialFecha','2025-01-04');assert.equal(cards().length,1);assert.match(find(4),/\$122\.00/);
 change('historialFecha','');change('historialTipo','todos');change('historialBusqueda','Ana','input');assert.equal(cards().length,2);assert.match(find(1),/\$140\.00/);
 change('historialBusqueda','','input');el('btnInvertirOrden').click();assert.match(cards()[0],/#1/);assert.match(find(2),/\$115\.00/);
 // El saldo individual se reconstruye para el cliente seleccionado, incluyendo ajustes.
 change('historialCliente','a');assert.equal(cards().length,2);assert.match(find(1),/Saldo cliente después: \$100\.00/);assert.match(find(4),/Saldo cliente después: \$80\.00/);
 change('historialCliente','b');assert.match(find(2),/Saldo cliente después: \$15\.00/);assert.match(find(3),/Saldo cliente después: \$42\.00/);
 change('historialCliente','todos');
 // Los tres formatos usan el mismo saldo y el mismo alcance, incluidos recibos.
 el('btnExportarCSVHistorial').click();csv=w.__download.blob.parts[0];assert.match(csv,/Saldo general inferido/);assert.match(csv,/recibo,100\.00,10\.00,140\.00/);assert.match(csv,/transferencia,20\.00,—,115\.00/);
 el('btnExportarExcelHistorial').click();assert.equal(sheet.find(r=>r['N° Op']===1)['Saldo general inferido'],140);assert.equal(sheet.find(r=>r['N° Op']===2)['Saldo general inferido'],115);
 el('btnExportarPDFHistorial').click();assert.equal(pdf.head[0][5],'Saldo general inferido');assert.equal(pdf.body.find(r=>r[0]==='1')[5],'$140.00');
 change('historialCliente','a');el('btnExportarCSVHistorial').click();assert.match(w.__download.blob.parts[0],/Saldo cliente inferido/);assert.match(w.__download.blob.parts[0],/recibo,100\.00,10\.00,100\.00/);
 el('btnExportarExcelHistorial').click();assert.equal(sheet.find(r=>r['N° Op']===1)['Saldo cliente inferido'],100);el('btnExportarPDFHistorial').click();assert.equal(pdf.head[0][5],'Saldo cliente inferido');assert.equal(pdf.body.find(r=>r[0]==='1')[5],'$100.00');
 assert.equal(JSON.stringify(w.__estado),before);
 // Saldos negativos son parte del total, incluso en clientes archivados.
 w.__estado.clientes[1].saldo=-8;change('historialCliente','todos');assert.match(find(4),/Saldo general después: \$72\.00/);w.__estado.clientes[1].saldo=42;
 // Más de 50 movimientos: cargar más no cambia ningún saldo calculado.
 const original=structuredClone(w.__estado);
 w.__estado.clientes[0].saldo=28;w.__estado.clientes[1].saldo=28;w.__estado.transferencias=[];
 w.__estado.recibos=Array.from({length:56},(_,i)=>({id:'p'+i,clienteId:i%2?'b':'a',numeroOp:i+1,fecha:fecha('2025-01-01'),monto:1,comision:0,neto:1}));
 // La vista ya estaba ascendente; volver a descendente y revelar la página siguiente.
 el('btnInvertirOrden').click();assert.equal(cards().length,50);assert.match(find(56),/Saldo general después: \$56\.00/);assert.match(find(7),/Saldo general después: \$7\.00/);assert.equal(find(1),undefined);
 d.querySelector('[data-action=historial-mas]').click();assert.equal(cards().length,56);assert.match(find(1),/Saldo general después: \$1\.00/);
 Object.assign(w.__estado,original);change('historialCliente','todos');
 // Datos legados incompletos, secuencias ambiguas y movimientos sin cliente no se inventan.
 w.__estado.recibos[1].neto=null;change('historialCliente','todos');assert.match(find(4),/Saldo general después: No disponible/);
 change('historialCliente','a');assert.match(find(4),/Saldo cliente después: \$80\.00/);change('historialCliente','todos');el('btnExportarExcelHistorial').click();assert.equal(sheet[0]['Saldo general inferido'],'No disponible');
 w.__estado.recibos[1].neto=27;w.__estado.transferencias[0].numeroOp=1;change('historialCliente','todos');assert.match(find(4),/No disponible/);
 w.__estado.transferencias[0].numeroOp=2;w.__estado.transferencias[0].clienteId='eliminado';change('historialCliente','todos');assert.match(find(4),/No disponible/);
 // Ocultar saldos también oculta la nueva columna en pantalla.
 w.__estado.transferencias[0].clienteId='b';el('toggleSaldoInicio').click();change('historialCliente','todos');assert.match(find(4),/Saldo general después: ••••••/);
 await wait();console.log('OK: historial general e individual, filtros, exportaciones y datos incompletos');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1});
