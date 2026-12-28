// La limpieza visual no debe quitar controles, estados ni advertencias críticas.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const html = fs.readFileSync('index.html', 'utf8');
const dom = new JSDOM(html);
const d = dom.window.document;
for (const [id, texto] of Object.entries({
  accionRecibir:'Recibir', accionTransferir:'Transferir', accionPendientes:'Pendientes BPA',
  tituloAcciones:'¿Qué querés hacer?', tituloRevisarSms:'Confirmar asignación',
  tituloRespaldo:'Revisar respaldo', tituloWhatsapp:'Revisar mensaje de WhatsApp'
})) assert.equal((d.getElementById(id).querySelector('strong') || d.getElementById(id)).textContent.trim(), texto);
for (const titulo of ['Clientes','Nueva operación','Saldos','Historial','Finanzas','Respaldo y datos'])
  assert([...d.querySelectorAll('.page-heading h1')].some(el => el.textContent === titulo), titulo);
assert.equal(d.querySelectorAll('.sheet-action small, .page-heading p, .home-heading p, #authSubtitle').length, 0);
assert.equal(d.querySelectorAll('#sub-transferir #smsBpa, #sub-transferir #referenciaTransferencia').length, 0);
for (const texto of ['Registrar un nuevo recibo','Revisar y asignar comprobantes','Todos tus movimientos en un solo lugar.','Tu gestión, más simple.'])
  assert(!d.body.textContent.includes(texto), texto);
for (const id of ['estadoSmsPendientes','detalleRevisarSms','resumenHistorialFiltrado','detalleComprobanteManual','detalleRespaldo','estadoWhatsapp'])
  assert(d.getElementById(id), id);
assert.match(d.getElementById('modalRespaldo').textContent, /reemplaza.*datos actuales.*copia/i);
assert.match(d.getElementById('avisoWhatsapp').textContent, /datos bancarios.*compartirán/s);
assert.match(d.getElementById('section-operaciones').textContent, /No pegues PIN ni claves/);
assert.match(d.getElementById('section-operaciones').textContent, /verificá la acreditación/i);
assert.match(d.getElementById('compararSaldoTarjeta').textContent, /no se guarda ni consulta al banco/i);
assert.match(html, /Saldos inferidos en orden de registro; pueden faltar ajustes antiguos/);
assert(d.getElementById('asignarSmsOrden'));
dom.window.close();
console.log('OK: títulos, textos simplificados y advertencias críticas');
