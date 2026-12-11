/* PDF real con datos sintéticos; no realiza solicitudes de red. */
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom'),{jsPDF}=require('jspdf');
(async()=>{
 const dom=new JSDOM(fs.readFileSync('cliente.html','utf8'),{url:'https://example.invalid/',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const user={id:'synthetic'},movimientos=Array.from({length:75},(_,i)=>({tipo:'recibo',fecha:1700000000000,monto:100+i,comision:2,neto:98+i,numeroOp:String(i+1)}));let pdf;
 w.jspdf={jsPDF:function(){const doc=new jsPDF();doc.save=name=>{pdf={name,pages:doc.getNumberOfPages(),bytes:Buffer.from(doc.output('arraybuffer'))};};return doc;}};
 w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user}},error:null}),onAuthStateChange(){},signOut:async()=>{}},rpc:async name=>name==='gestor_estado_cuenta_cliente'?{data:'activo',error:null}:name==='gestor_portal_cliente'?{data:{nombre:'Cliente de prueba',movimientos},error:null}:name==='gestor_contacto_para_cliente'?{data:{},error:null}:{error:{}}})};
 w.eval(fs.readFileSync('portal-cliente.js','utf8')); await new Promise(r=>setTimeout(r,100));
 assert.equal(d.getElementById('cuenta').hidden,false);d.getElementById('descargarEstado').click();
 assert.equal(pdf.name,'estado-cuenta-gestor.pdf');assert(pdf.pages>1);assert.equal(pdf.bytes.subarray(0,4).toString(),'%PDF');assert(pdf.bytes.includes(Buffer.from('No es un comprobante bancario')));assert(!pdf.bytes.includes(Buffer.from('Saldo actual en Gestor')));
 d.querySelector('#listaMovimientos .mov-descargar').click();assert.equal(pdf.name,'comprobante-gestor.pdf');assert.equal(pdf.pages,1);
 dom.window.close();console.log('OK: PDF real multipágina y comprobante sin datos no autorizados');
})().catch(e=>{console.error(e);process.exitCode=1});
