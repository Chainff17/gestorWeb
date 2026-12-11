/* Chromium con datos sintéticos; no conecta con Supabase ni toca datos reales. */
const {chromium}=require('playwright-core'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const root=path.join(__dirname,'..');
 const server=http.createServer((req,res)=>{const name=req.url.split('?')[0].slice(1)||'cliente.html';if(!['cliente.html','portal-cliente.js','portal-cliente.css'].includes(name)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html'});res.end(fs.readFileSync(path.join(root,name)));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  for(const [width,height] of [[320,568],[390,844],[568,320],[768,1024],[1440,900]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600});await context.route('https://**/*',r=>r.abort());
   await context.addInitScript(()=>{
    let status='pendiente',changed=false;const user={id:'synthetic'};
    window.__pdf=[];window.jspdf={jsPDF:class{constructor(){this.lines=[];this.internal={pageSize:{getWidth:()=>210,getHeight:()=>297}};window.__pdf.push(this)} setFontSize(){} splitTextToSize(t){return [t]} text(t){this.lines.push(t)} addPage(){} save(n){this.name=n}}};
    window.supabase={createClient:()=>({functions:{invoke:async(name,args)=>{if(name!=='activar-cuenta-cliente' || args.body.actual!=='clave-temporal-123')return {error:{}};changed=true;status='activo';return {data:{ok:true},error:null};}},auth:{getSession:async()=>({data:{session:{user}},error:null}),onAuthStateChange(){},updateUser:async()=>{changed=true;return {error:null}},signOut:async()=>({error:null})},rpc:async name=>{
     if(name==='gestor_contacto_publico_portal')return {data:{whatsapp:'5351234567',correo:'gestor@example.invalid'},error:null};
     if(name==='gestor_contacto_para_cliente')return {data:{whatsapp:'5351234567',correo:'gestor@example.invalid'},error:null};
     if(name==='gestor_estado_cuenta_cliente')return {data:status,error:null};
     if(name==='gestor_activar_cuenta_cliente'){if(changed){status='activo';return {data:true,error:null};}return {data:false,error:null};}
     if(name==='gestor_portal_cliente')return {data:{nombre:'Nombre largo de cliente de prueba',saldo:23456.78,movimientos:[{tipo:'recibo',fecha:1700000000000,monto:20000,comision:300,neto:19700,numeroOp:'1'},{tipo:'transferencia',fecha:1700000001000,monto:2500,numeroOp:'2',tipoDestino:'tarjeta',destino:'•••• 8899',banco:'BPA',referencia:'TEST-123',saldoRestante:17500}]},error:null};
     return {error:{message:'unexpected'}};
    }})};
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}/cliente.html`);await page.locator('#cambiarClave').waitFor({state:'visible'});
   async function check(stage){const issues=await page.evaluate(()=>{const result=[];if(document.documentElement.scrollWidth>innerWidth+1)result.push('desborda pantalla');for(const e of document.querySelectorAll('button,input,select,.card,.mov')){const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(!r.width||!r.height||s.display==='none'||s.visibility==='hidden')continue;if(r.left< -1||r.right>innerWidth+1)result.push(`${e.id||e.className}: sale de pantalla`);if(e.matches('input,select,button')&&(r.height<44||r.width<40))result.push(`${e.id}: toque pequeño`);if(e.matches('input,select')&&parseFloat(s.fontSize)<16)result.push(`${e.id}: fuente pequeña`);}return result;});assert.deepEqual(issues,[],`${width} ${stage}: ${issues}`);}
   await check('primera clave');await page.locator('#claveActual').fill('clave-temporal-123');await page.locator('#nuevaClave').fill('clave-segura-123');await page.locator('#confirmarClave').fill('clave-segura-123');await page.click('#formClave button');await page.locator('#cuenta').waitFor({state:'visible'});await check('cuenta');assert.equal(await page.locator('.mov').count(),2);assert.match(await page.locator('#saldo').textContent(),/23\.456,78/);
   await page.locator('#listaMovimientos details summary').nth(0).click();await page.locator('#listaMovimientos details summary').nth(1).click();await check('detalles abiertos');assert.match(await page.locator('#listaMovimientos details').nth(0).textContent(),/Comisión/);assert.match(await page.locator('#listaMovimientos details').nth(1).textContent(),/8899/);
   await page.locator('#filtroTipo').selectOption('recibo');assert.equal(await page.locator('#listaMovimientos .mov').count(),1);await page.click('#descargarEstado');assert.equal(await page.evaluate(()=>window.__pdf[0].name),'estado-cuenta-gestor.pdf');await page.click('#limpiarFiltros');assert.equal(await page.locator('#listaMovimientos .mov').count(),2);assert.equal(await page.locator('#contactoWhatsappCliente').getAttribute('href'),'https://wa.me/5351234567');await check('filtros y contacto');
   await page.click('#salir');await page.locator('#acceso').waitFor({state:'visible'});await page.waitForFunction(()=>document.getElementById('whatsappInicio').getAttribute('href')==='https://wa.me/5351234567');assert.equal(await page.locator('#correoInicio').getAttribute('href'),'mailto:gestor@example.invalid');assert.equal(await page.locator('#acceso a[href="index.html"]').count(),0);await check('acceso');assert.deepEqual(errors,[]);await context.close();console.log(`✓ Portal ${width}x${height}: acceso, contraseña y consulta`);
  }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
