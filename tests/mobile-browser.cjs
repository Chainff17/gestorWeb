/* Prueba visual de geometría en Chromium. Requiere CHROMIUM_PATH apuntando a
   un Chromium instalado y npm install. Ejemplo: CHROMIUM_PATH=/usr/bin/chromium npm run test:mobile */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright-core');

(async () => {
  if (!process.env.CHROMIUM_PATH) throw new Error('Definí CHROMIUM_PATH con la ruta de Chromium.');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
  const server = http.createServer((req, res) => { const name=req.url.split('?')[0].split('#')[0]; const files={'/cliente.html':['cliente.html','text/html'],'/portal-cliente.js':['portal-cliente.js','text/javascript'],'/portal-cliente.css':['portal-cliente.css','text/css']}; const f=files[name]; res.writeHead(200, {'Content-Type':f?f[1]:'text/html; charset=utf-8'}); res.end(f?fs.readFileSync(path.join(__dirname,'..',f[0])):html); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox'], headless:true});
    for (const [width,height] of [[320,568],[360,640],[390,844],[430,932],[568,320],[768,1024],[1100,800],[1440,900],[1920,1080]]) {
      const mobile = width < 600;
      const context = await browser.newContext({viewport:{width,height}, isMobile:mobile, hasTouch:mobile});
      await context.route('https://**/*', route => route.abort());
      await context.addInitScript(() => {
        const date = new Date(); date.setHours(0,0,0,0); const fecha=date.getTime(), fechaSms=date.getDate()+'/'+(date.getMonth()+1)+'/'+date.getFullYear();
        const session = {user:{id:'test-mobile',email:'mobile@example.invalid',user_metadata:{username:'Usuario de prueba'}}};
        const payload = {clientes:[{id:'a',nombre:'Valentina Rodríguez Fernández',comision:1.5,saldo:-12345.67,whatsapp:'5351234567',nota:'Observación de prueba'}, {id:'b',nombre:'ClienteConUnNombreMuyLargoSinEspaciosParaProbar',comision:2,saldo:123456789012.89}],recibos:[{id:'r',clienteId:'a',monto:60000,neto:59000,comision:1000,fecha,numeroOp:1}],transferencias:[{id:'t',clienteId:'a',monto:71345.67,fecha,numeroOp:2,saldoAntes:59000,tipoDestino:'tarjeta',numeroDestino:'9212129938675427',banco:'Banco Popular de Ahorro',referenciaBpa:'TEST123',plantillaBpa:'Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: '+fechaSms+'\nBeneficiario: 9212XXXXXXXX5427\nMonto: 71345.67 CUP\nNro. Transaccion: TEST123\n[SALDO DE GESTOR]'}],finanzas:[{id:'f',clienteId:'a',monto:12345.67,tipo:'gasto',descripcion:'Préstamo a Valentina Rodríguez Fernández',fecha}]};
        const snapshot={payload,revision:1,updated_at:new Date().toISOString()};
        localStorage.setItem('gestor_cloud_dispositivoanterior',JSON.stringify(payload));
        window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:table=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:table==='gestor_sms_bpa'?[{id:'sms-test',fecha:'2025-12-02',monto:50.25,destino:'1111',estado:'pendiente',referencia:'TEST123',tipo:'tarjeta'}]:[],error:null}),maybeSingle:async()=>({data:table==='gestor_preferencias'?{preferencias:{monedas:['USD','EUR'],oscuro:false,saldoOculto:false}}:snapshot,error:null}),upsert:async()=>({error:null}),insert:async()=>({error:null}),then:resolve=>resolve({count:3,error:null})}; return q},rpc:async name=>name==='gestor_listar_tarjetas_propias'?{data:[{id:'card1',nombre:'Mi tarjeta',ultimos:'1111',saldo:50.25,entradas:[{id:'entry1',fecha:'2025-12-02',monto:50.25,referencia:'TEST1',revertido:false}]}],error:null}:name==='gestor_puede_administrar_portal'?{data:true,error:null}:name==='gestor_vista_previa_cliente'?{data:{estado:'activo',proyeccion:{nombre:'Valentina de prueba',saldo:123,movimientos:[{tipo:'recibo',monto:50,fecha:1700000000000,numeroOp:'4'}]},contacto:{}},error:null}:name==='gestor_listar_accesos_cliente'?{data:window.testingAcceso?[{cliente_id:'a',estado:'activo',ver_saldo:true,ver_recientes:false,ver_historial:true,version_permisos:0}]:[],error:null}:{data:{ok:true,revision:2},error:null},functions:{invoke:async()=>({data:{rates:[],generated_at:new Date().toISOString()},error:null})},channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){}})};
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async texto=>{if(window.blockClipboard) throw Error('denied'); window.copiedMessage=texto;}}});
        window.Chart=class {destroy(){}};
      });
      const page=await context.newPage();
      await page.emulateMedia({reducedMotion:'reduce'});
      const errors=[]; page.on('pageerror', error => errors.push(error.message));
      await page.goto(url); await page.waitForSelector('#appContent.show');
      async function check(label) {
        const issues = await page.evaluate(({mobile}) => {
          const problems=[];
          const anchoVisible=window.visualViewport ? window.visualViewport.width : innerWidth;
          if (document.documentElement.scrollWidth > anchoVisible + 1) problems.push(`documento ${document.documentElement.scrollWidth}/${anchoVisible}`);
          for (const el of document.querySelectorAll('body *')) {
            const r=el.getBoundingClientRect(), style=getComputedStyle(el);
            if (!r.width || !r.height || style.visibility==='hidden' || style.display==='none' || el.closest('.rates-viewport')) continue;
            if (r.left < -2 || r.right > anchoVisible+2) problems.push(`${el.tagName}#${el.id} sale de pantalla`);
            if (el.matches('.cliente-card, .operacion-card, .stat-card, .saldo-total, .balance-amount, .preview-box') && el.scrollWidth > el.clientWidth + 3 && style.overflowX === 'visible') problems.push(`${el.tagName}#${el.id} contenido cortado`);
            if (mobile && el.matches('button, [role="button"], summary') && (r.width < 40 || r.height < 40)) problems.push(`${el.tagName}#${el.id} toque ${Math.round(r.width)}x${Math.round(r.height)}`);
            if (mobile && el.matches('.form-group input:not([type=checkbox]):not([type=radio]), .form-group select, .form-group textarea, .input-comision, .buscador-cliente') && parseFloat(style.fontSize) < 16) problems.push(`${el.tagName}#${el.id} texto menor a 16px`);
          }
          return problems;
        }, {mobile});
        assert.deepEqual(issues, [], `${width}x${height} ${label}: ${issues.join('; ')}`);
      }
      async function contrast(label, pairs) {
        const results = await page.evaluate(pairs => {
          function luminance(color) {
            const values = color.match(/[\d.]+/g).slice(0,3).map(Number).map(n => {
              const v = n / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
            });
            return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
          }
          return pairs.map(([text, background]) => {
            const fg = luminance(getComputedStyle(document.querySelector(text)).color);
            const bg = luminance(getComputedStyle(document.querySelector(background)).backgroundColor);
            return {text, background, ratio:(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)};
          });
        }, pairs);
        for (const result of results) assert(result.ratio >= 4.5, `${label}: contraste insuficiente ${JSON.stringify(result)}`);
      }
      await check('inicio'); await page.waitForFunction(() => document.querySelector('#textoAvisoSms').textContent.includes('3 comprobantes'));
      assert.equal(await page.evaluate(() => document.body.classList.contains('dark-mode')), false, 'el modo claro debe estar activo');
      assert.equal(await page.locator('#btnTemaInicio').textContent(), 'Tema: claro');
      assert.equal(await page.locator('#btnTemaInicio').getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.home-activity')).backgroundColor), 'rgb(255, 255, 255)', 'tarjetas blancas en modo claro');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.balance-hero')).backgroundColor), 'rgb(255, 255, 255)', 'saldo blanco en modo claro');
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', 'fondo blanco en modo claro');
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundImage), 'none', 'sin gradiente en el fondo claro');
      await contrast('claro', [['.home-heading h1','body'], ['#textoAvisoSms','#avisoSmsInicio'], ['.home-activity .home-activity-header h2','.home-activity'], ['.bottom-menu button.active','.bottom-menu'], ['#syncStatus','#syncStatus'], ['.status .online-text','header'], ['.rates-head strong','.rates-bar'], ['.rates-head span','.rates-bar'], ['#consultarTasas','#consultarTasas'], ['.balance-top','.balance-hero'], ['.balance-amount','.balance-hero'], ['.balance-caption','.balance-hero'], ['.balance-toggle','.balance-toggle']]);
      await page.click('#irPendientesSms'); assert.equal(await page.locator('#btnMostrarPendientes').getAttribute('aria-pressed'),'true'); assert.equal(await page.locator('#sub-recibir').isVisible(),false); assert.equal(await page.locator('#detallesListaSms').evaluate(e=>e.open),true); await check('bandeja desde inicio'); await page.locator('#clienteSmsOrden').selectOption('a'); assert.match(await page.locator('#siguienteSmsOrden').textContent(),/Cliente: Valentina/); assert.equal(await page.locator('#asignarSmsOrden').isEnabled(),true); await check('asignación consecutiva'); assert.equal(await page.locator('#listaSmsPendientes').isVisible(),true); await page.locator('#listaSmsPendientes select[data-sms-id]').selectOption('a'); await page.locator('#listaSmsPendientes button').first().click(); await check('confirmación SMS'); await contrast('SMS claro', [['.sms-status','.sms-status'], ['.sms-detail','.sms-card'], ['.sms-card select','.sms-card select'], ['#confirmarRevisarSms','#confirmarRevisarSms']]); await page.click('#cancelarRevisarSms'); await page.locator('#listaSmsPendientes select[data-sms-id]').selectOption({label:'Tarjeta propia: Mi tarjeta ···· 1111'}); assert.equal(await page.locator('#listaSmsPendientes select').count(),1); await page.locator('#clienteSmsOrden').selectOption({label:'Tarjeta propia: Mi tarjeta ···· 1111'}); assert.match(await page.locator('#siguienteSmsOrden').textContent(),/Tarjeta propia: Mi tarjeta/); await check('tarjeta propia en pendientes'); await page.click('#bottomMenu [data-section=inicio]');
      await page.click('#bottomMenu [data-section=clientes]'); await check('clientes'); await contrast('clientes claro', [['#listaClientesResumen .nombre','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .comision','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .saldo.negativo','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .acciones button','#listaClientesResumen .acciones button']]);
      await page.locator('#listaClientesResumen [data-action=acceso-cliente]').first().click(); await page.locator('#formAccesoCliente').waitFor({state:'visible'}); await check('cuenta del cliente'); await page.click('#cerrarAccesoCliente');
      await page.evaluate(()=>{window.testingAcceso=true}); await page.locator('#listaClientesResumen [data-action=acceso-cliente][data-id=a]').click(); await page.locator('#accionesAccesoCliente').waitFor({state:'visible'}); await check('permisos del cliente'); assert.equal(await page.locator('#permisoSaldo').isChecked(),true); assert.equal(await page.locator('#permisoHistorial').isChecked(),true); await page.click('#verVistaPreviaCliente'); const preview=page.frameLocator('#marcoVistaPreviaCliente'); await preview.locator('#cuenta').waitFor({state:'visible'}); assert.match(await preview.locator('#saludo').textContent(),/Valentina de prueba/); assert.match(await preview.locator('#saldo').textContent(),/123,00/); assert.equal(await preview.locator('#salir').isVisible(),false); await check('vista previa cliente'); await page.click('#cerrarVistaPreviaCliente'); await page.click('#cerrarAccesoCliente');
      await page.click('#btnMostrarComisiones'); await check('comisiones');
      await page.click('#btnMostrarAgregarCliente'); await check('nuevo cliente');
      await page.click('#btnMostrarListaClientes'); await page.locator('#listaClientesResumen [data-action=ficha-cliente]').first().click();
      await page.locator('#modalFicha details').last().locator('summary').click(); await check('ficha'); await page.click('#cerrarFicha');
      await page.click('#abrirAcciones'); await check('acciones'); await page.click('#accionRecibir'); await check('recibir'); assert.equal(await page.locator('#bandejaSmsBpa').isVisible(),false); await contrast('recibo claro', [['#recibirNeto','#recibirNeto']]);
      await page.click('#btnMostrarPendientes'); assert.equal(await page.locator('#sub-recibir').isVisible(),false); await page.locator('#detallesSeguimientoSms > summary').click(); await check('seguimiento SMS');
      await page.click('#btnMostrarComprobante'); assert.equal(await page.locator('#btnMostrarComprobante').getAttribute('aria-pressed'),'true'); await check('registrar comprobante');
      assert.equal(await page.locator('#smsBpa, #referenciaTransferencia').count(),0); await page.locator('#textoComprobanteManual').fill('Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nMonto: 50.25 CUP\nNro. Transaccion: '+ 'T'.repeat(80) +'\nSaldo restante: CR 900.00 CUP'); await page.locator('#clienteComprobanteManual').selectOption('a'); await page.locator('#revisarComprobanteManual').click(); assert.match(await page.locator('#detalleComprobanteManual').textContent(),/Saldo del cliente después/); assert.doesNotMatch(await page.locator('#detalleComprobanteManual').textContent(),/900\.00/); await check('revisión comprobante');
      await page.click('#btnMostrarTransferir'); await check('transferir');
      await page.click('#bottomMenu [data-section=historial]'); await check('historial');
      await page.locator('#listaHistorial [data-action=whatsapp-transfer][data-id=t]').click(); await page.locator('#abrirWhatsapp').waitFor({state:'visible'}); assert.match(await page.locator('#destinoWhatsapp').textContent(),/5351234567/); assert.match(await page.locator('#mensajeWhatsapp').textContent(),/Saldo de Gestor/); await check('revisión WhatsApp'); await page.click('#cancelarWhatsapp');
      await page.locator('#listaHistorial [data-action=whatsapp-grupo][data-id=t]').click(); await page.locator('#abrirWhatsapp').waitFor({state:'visible'}); assert.match(await page.locator('#destinoWhatsapp').textContent(),/elegí el grupo/); assert.match(await page.locator('#avisoWhatsapp').textContent(),/Todos sus integrantes/); await check('revisión grupo WhatsApp'); await page.click('#cancelarWhatsapp');
      await page.click('#bottomMenu [data-section=clientes]'); await page.locator('#listaClientesResumen [data-action=edit-cliente][data-id=a]').click(); await page.locator('#mcGrupoWhatsapp').fill('https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV'); await check('editar enlace de grupo'); await page.click('#mcGuardar');
      await page.click('#bottomMenu [data-section=historial]');
      await page.evaluate(()=>{ window.realConfirm=window.confirm; window.confirm=msg=>{window.quickReview=msg; return true}; window.realExecCommand=document.execCommand.bind(document); document.execCommand=()=>{window.quickCopied=[...document.querySelectorAll('textarea')].find(el=>el.style.left==='-9999px').value;return true}; document.addEventListener('click',e=>{const el=e.target.closest('[data-action=whatsapp-grupo]');if(el && window.interceptQuick!==false && el.getAttribute('href').startsWith('https://chat.whatsapp.com/')){window.quickHref=el.href;window.quickPrevented=e.defaultPrevented;e.preventDefault()} }); });
      await page.locator('#listaHistorial [data-action=whatsapp-grupo][data-id=t]').click(); assert.equal(await page.evaluate(()=>window.quickPrevented),false); assert.equal(await page.evaluate(()=>window.quickHref),'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV'); assert.match(await page.evaluate(()=>window.quickCopied),/Saldo de Gestor/); assert.match(await page.evaluate(()=>window.quickReview),/no el SMS bancario original/); await check('clic directo al grupo');
      await page.evaluate(()=>{document.execCommand=()=>false}); await page.locator('#listaHistorial [data-action=whatsapp-grupo][data-id=t]').click(); await page.locator('#copiarParaGrupo').waitFor({state:'visible'}); assert.equal(await page.locator('#abrirWhatsapp').isVisible(),false); await check('copiar para el grupo'); await page.click('#copiarParaGrupo'); await page.locator('#abrirWhatsapp').waitFor({state:'visible'}); assert.equal(await page.locator('#abrirWhatsapp').getAttribute('href'),'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV'); assert.match(await page.evaluate(()=>window.copiedMessage),/Saldo de Gestor/); await check('abrir grupo'); await page.click('#cancelarWhatsapp');
      await page.evaluate(()=>{window.blockClipboard=true}); await page.locator('#listaHistorial [data-action=whatsapp-grupo][data-id=t]').click(); await page.click('#copiarParaGrupo'); await page.locator('#copiaManualGrupo').waitFor({state:'visible'}); assert.equal(await page.locator('#abrirWhatsapp').isVisible(),false); await check('copia manual para grupo'); await page.click('#confirmarCopiaManualGrupo'); await page.locator('#abrirWhatsapp').waitFor({state:'visible'}); await check('abrir grupo tras copia manual'); await page.click('#cancelarWhatsapp'); await page.evaluate(()=>{window.blockClipboard=false; window.copiedMessage=''});
      await page.locator('#listaHistorial [data-action=nota-op][data-id=t]').click(); await check('nota privada'); await page.click('#cancelarNotaOperacion');
      await page.locator('#listaHistorial [data-action=copy-transfer][data-id=t]').click(); await page.waitForFunction(()=>!!window.copiedMessage); assert.match(await page.evaluate(()=>window.copiedMessage),/Banco Popular de Ahorro/); assert.equal(await page.evaluate(()=>window.copiedMessage),await page.evaluate(()=>window.quickCopied)); assert.equal(await page.locator('#modalVistaMensaje').count(),0); await check('copia directa');
      await page.locator('#listaHistorial [data-action=edit-op][data-id=t]').click(); await check('editar operación');
      await page.locator('#modalCliente').selectOption('b'); assert.match(await page.locator('#vistaAjuste').textContent(),/Saldo actual de/); assert.equal(await page.locator('#modalMonto').isDisabled(),true); await check('cambio de cliente');
      if (width===390) {
        await page.click('#modalGuardar'); const moved=await page.evaluate(()=>JSON.parse(localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_test-mobile'))); assert.equal(moved.transferencias.find(t=>t.id==='t').clienteId,'b'); assert.equal(moved.clientes.find(c=>c.id==='a').saldo,59000);
        await page.locator('#listaHistorial [data-action=edit-op][data-id=t]').click(); await page.locator('#modalCliente').selectOption('a'); await page.click('#modalGuardar'); const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_test-mobile'))); assert.equal(restored.transferencias.find(t=>t.id==='t').clienteId,'a'); assert(Math.abs(restored.clientes.find(c=>c.id==='a').saldo+12345.67)<0.001); await page.locator('#listaHistorial [data-action=edit-op][data-id=t]').click();
      } else await page.locator('#modalCliente').selectOption('a');
      assert.equal(await page.locator('#modalMonto').isEnabled(),true);
      await page.locator('#modalMonto').fill('70000'); assert((await page.locator('#vistaAjuste').textContent()).includes('Saldo final')); await page.click('#modalCancelar');
      await page.locator('#listaHistorial [data-action=edit-op][data-id=r]').click(); await check('editar recibo');
      await page.locator('#modalMonto').fill('120000'); assert.equal(Number(await page.locator('#modalComision').inputValue()),2000); await page.click('#modalCancelar');
      await page.click('#bottomMenu [data-section=finanzas]'); await check('finanzas');
      await page.click('#btnMostrarRegistrarFinanza'); await check('registrar finanza');
      await page.click('#menuHamburguesa'); await check('perfil'); await page.click('#btnInstalarMenu'); await check('instalar gestor'); await page.click('#cerrarInstalacion');
      await page.click('#menuHamburguesa'); await page.click('#dropdownMenu [data-section=saldo]'); await page.locator('#listaTarjetasPropias details summary').click(); assert.match(await page.locator('#listaTarjetasPropias').textContent(),/Mi tarjeta/); await check('saldos y tarjeta propia'); await page.locator('#nuevoSaldoTarjeta').fill('1450.50'); await check('comparación de tarjeta');
      await page.click('#menuHamburguesa'); await page.click('#dropdownMenu [data-section=bd]'); await check('respaldo');
      await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('Sincronizado')); await page.click('#btnVerCopiasLocales'); await check('copias locales');
      await page.locator('#listaCopiasLocales button').last().click(); await check('revisar copia local'); await page.click('#cancelarRespaldo');
      await page.click('#menuHamburguesa'); await page.click('#btnMiCuenta'); await check('cuenta'); await page.locator('#contactoPortalConfig summary').click(); await page.locator('#guardarContactoPortal').waitFor({state:'visible'}); await check('contacto para clientes'); await page.click('#cuentaPermisosClientes'); await check('acceso desde mi cuenta'); await page.click('#menuHamburguesa'); await page.click('#menuPermisosClientes'); await check('acceso desde menú');
      await page.click('#menuHamburguesa'); await page.click('.profile-config summary'); await page.click('#btnMonedas'); await check('monedas'); await page.click('#cerrarMonedas');
      await page.click('#menuHamburguesa');
      if (!await page.locator('.profile-config').evaluate(el=>el.open)) await page.click('.profile-config summary');
      assert.match(await page.locator('#btnDarkMode').textContent(), /Tema: claro.*Cambiar a oscuro/); await page.click('#btnDarkMode'); await page.click('#bottomMenu [data-section=inicio]'); assert.equal(await page.locator('#btnTemaInicio').textContent(), 'Tema: oscuro'); assert.equal(await page.locator('#btnTemaInicio').getAttribute('aria-pressed'), 'true'); await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(17, 28, 43)' && getComputedStyle(document.querySelector('.home-heading h1')).color === 'rgb(240, 246, 255)' && getComputedStyle(document.querySelector('.home-activity')).backgroundColor === 'rgb(28, 45, 67)' && getComputedStyle(document.querySelector('.home-activity h2')).color === 'rgb(240, 246, 255)'); await check('modo oscuro'); await contrast('oscuro', [['.home-heading h1','body'], ['#textoAvisoSms','#avisoSmsInicio'], ['.home-activity .home-activity-header h2','.home-activity'], ['.bottom-menu button.active','.bottom-menu'], ['#syncStatus','#syncStatus'], ['.status .online-text','header']]);
      await page.click('#bottomMenu [data-section=clientes]'); await check('clientes en oscuro'); await contrast('clientes oscuro', [['#listaClientesResumen .nombre','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .comision','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .saldo.negativo','#listaClientesResumen .cliente-card'], ['#listaClientesResumen .acciones button','#listaClientesResumen .acciones button']]);
      await page.click('#abrirAcciones'); await page.click('#accionPendientes'); await check('SMS en oscuro'); await contrast('SMS oscuro', [['.sms-status','.sms-status'], ['.sms-detail','.sms-card'], ['.sms-card select','.sms-card select']]);
      await page.click('#menuHamburguesa');
      assert.match(await page.locator('#btnDarkMode').textContent(), /Tema: oscuro.*Cambiar a claro/);
      await page.click('#menuHamburguesa'); await page.click('#bottomMenu [data-section=inicio]');
      await page.click('#btnTemaInicio'); assert.equal(await page.locator('#btnTemaInicio').textContent(), 'Tema: claro');
      assert.equal(await page.evaluate(() => document.body.classList.contains('dark-mode')), false, 'se vuelve al modo claro');
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.balance-hero')).backgroundColor === 'rgb(255, 255, 255)' && getComputedStyle(document.querySelector('.home-heading h1')).color === 'rgb(23, 43, 66)');
      await check('modo claro tras cambio'); await contrast('claro tras cambio', [['.balance-amount','.balance-hero'], ['.balance-caption','.balance-hero']]);
      assert.deepEqual(errors, [], `errores JS: ${errors.join('; ')}`);
      // Navegación nativa real en Chromium: ruta simulada, sin contactar WhatsApp.
      if (width===390) {
        let copiedByBrowser=''; await page.exposeFunction('recordCopyForTest',text=>{copiedByBrowser=text});
        await page.route('https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV',route=>route.fulfill({status:200,contentType:'text/html',body:'grupo simulado'}));
        await page.click('#bottomMenu [data-section=historial]');
        await page.evaluate(()=>{window.interceptQuick=false;window.confirm=window.realConfirm;document.execCommand=window.realExecCommand;document.addEventListener('copy',()=>window.recordCopyForTest(document.activeElement.value));});
        page.once('dialog',dialog=>dialog.accept());
        await page.locator('#listaHistorial [data-action=whatsapp-grupo][data-id=t]').click();
        await page.waitForURL('https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV'); assert.match(copiedByBrowser,/Saldo de Gestor/); assert.doesNotMatch(copiedByBrowser,/900\.00/);
      }
      await context.close();
      const authContext=await browser.newContext({viewport:{width,height}, isMobile:mobile, hasTouch:mobile});
      await authContext.route('https://**/*', route=>route.abort());
      await authContext.addInitScript(() => { window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})}; });
      const auth=await authContext.newPage(); await auth.emulateMedia({reducedMotion:'reduce'}); await auth.goto(url);
      await auth.waitForSelector('#authScreen', {state:'visible'});
      async function checkAuth(label, last) {
        await auth.waitForTimeout(150);
        const control=auth.locator(last); await control.scrollIntoViewIfNeeded();
        await control.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})); await auth.waitForTimeout(100);
        const bounds=await control.boundingBox();
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width+1 && bounds.y >= 0 && bounds.y + bounds.height <= height+1, `${width}x${height} ${label} no accesible: ${JSON.stringify(bounds)}`);
        assert.equal(await auth.evaluate(()=>document.documentElement.scrollWidth),width, `${width}x${height} ${label} desborda`);
        const inputs=auth.locator('#authScreen input:visible');
        for (const input of await inputs.all()) assert(Number.parseFloat(await input.evaluate(el=>getComputedStyle(el).fontSize)) >= 16 || !mobile, `${label}: texto pequeño`);
      }
      await checkAuth('iniciar sesión', '#btnLogin'); await auth.click('#btnInstalarAuth'); await checkAuth('instalación antes de ingresar', '#cerrarInstalacion'); await auth.click('#cerrarInstalacion'); await auth.click('#switchToRegister');
      await checkAuth('registro', '#btnRegister'); await auth.click('#switchToLogin');
      await auth.click('#switchToRecovery'); await checkAuth('recuperación', '#btnRecovery');
      await authContext.close();
      console.log(`✓ ${width}x${height}: acceso, pantallas, formularios, navegación y modales`);
    }
  } finally { if (browser) await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error); process.exitCode=1});
