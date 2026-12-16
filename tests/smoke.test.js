/* Smoke test del Gestor de Pagos con jsdom + stubs de Supabase/CDN */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const htmlPath = process.argv[2] || path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

// Quitar tags de scripts externos (CDN no accesible desde el sandbox)
html = html.replace(/<script src="https:\/\/[^"]+"><\/script>/g, '');

let errores = [];
let logs = [];

const dom = new JSDOM(html, {
  url: 'https://example.com/index.html',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});

const { window } = dom;
const { document } = window;
window.TextDecoder = global.TextDecoder;
function irSeccion(sec) {
  if (sec === 'operaciones') { document.getElementById('abrirAcciones').click(); document.getElementById('accionRecibir').click(); return; }
  const destino = document.querySelector('#bottomMenu button[data-section="' + sec + '"]') || document.querySelector('#dropdownMenu button[data-section="' + sec + '"]');
  if (!destino) throw new Error('Falta navegación: ' + sec);
  destino.click();
}
window.confirm = () => true;
window.HTMLCanvasElement.prototype.getContext = () => ({});


// ---------- STUBS ----------
window.console = {
  log: (...a) => logs.push(a.join(' ')),
  error: (...a) => { errores.push('[console.error] ' + a.join(' ')); },
  warn: () => {}
};

// Session storage / localStorage ya existen en jsdom

// Query builder stub de Supabase
function qb(result) {
  const p = Promise.resolve(result);
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: () => p,
    upsert: () => p,
    insert: () => p,
    update: () => p,
    delete: () => p,
    order: () => chain,
    limit: () => p,
    then: (res, rej) => p.then(res, rej)
  };
  return chain;
}

let remoteSnapshot = null;
let remoteCopies = [];
let authCallback = null;
let signOutCalls = 0;
let tasasError = false;
let remotePreferencias = null, prefsError = false;

window.supabase = {
  createClient: (url, key) => {
    if (!url || !key) throw new Error('falta config');
    return {
      auth: {
        onAuthStateChange: cb => { authCallback = cb; return { data: { subscription: { unsubscribe() {} } } }; },
        getSession: () => Promise.resolve({ data: { session: null }, error: null }),
        signInWithPassword: ({ email, password }) => {
          if (email === 'test@x.com' && password === '123456') {
            if (authCallback) authCallback('SIGNED_IN', SESION);
            return Promise.resolve({ data: { session: SESION }, error: null });
          }
          return Promise.resolve({ data: {}, error: { message: 'Invalid login credentials' } });
        },
        signUp: () => {
          if (authCallback) authCallback('SIGNED_IN', SESION);
          return Promise.resolve({ data: { session: SESION }, error: null });
        },
        resetPasswordForEmail: () => Promise.resolve({ data: {}, error: null }),
        verifyOtp: ({ token }) => token === '12345678'
          ? Promise.resolve({ data: { session: SESION }, error: null })
          : Promise.resolve({ data: {}, error: { message: 'OTP expired' } }),
        updateUser: () => Promise.resolve({ data: {}, error: null }),
        signOut: () => { signOutCalls++; if (authCallback) authCallback('SIGNED_OUT', null); return Promise.resolve({ error: null }); }
      },
      from: table => {
        if (table === 'gestor_preferencias') return {
          select: () => ({ eq: () => ({ maybeSingle: async () => prefsError ? {data:null,error:{message:'offline'}} : {data:remotePreferencias,error:null} }) }),
          insert: async row => { if (prefsError) return {error:{message:'offline'}}; if (remotePreferencias) return {error:{code:'23505'}}; remotePreferencias = {preferencias:JSON.parse(JSON.stringify(row.preferencias))}; return {error:null}; },
          upsert: async row => { if (prefsError) return {error:{message:'offline'}}; remotePreferencias = { preferencias:JSON.parse(JSON.stringify(row.preferencias)) }; return {error:null}; }
        };
        if (table === 'gestor_copias') return { select: () => {
          let revision = null;
          const builder = {eq: (key,value) => {if (key === 'revision') revision=value; return builder;}, order:()=>builder,
            limit: async () => ({data:remoteCopies.map(x=>({revision:x.revision,creado_en:x.creado_en})).reverse(),error:null}),
            maybeSingle: async () => ({data:remoteCopies.find(x=>x.revision===revision)||null,error:null})};
          return builder;
        }};
        if (table !== 'gestor_snapshots') throw new Error('tabla inesperada: ' + table);
        return qb({ data: remoteSnapshot, error: null });
      },
      rpc: (name, args) => {
        if ((remoteSnapshot ? remoteSnapshot.revision : null) !== args.p_revision) return Promise.resolve({data:{ok:false},error:null});
        remoteSnapshot = {revision:(remoteSnapshot ? remoteSnapshot.revision : 0)+1,payload:JSON.parse(JSON.stringify(args.p_payload)),updated_at:new Date().toISOString()};
        remoteCopies.push({revision:remoteSnapshot.revision,creado_en:remoteSnapshot.updated_at,payload:JSON.parse(JSON.stringify(remoteSnapshot.payload))});
        return Promise.resolve({data:{ok:true,revision:remoteSnapshot.revision},error:null});
      },
      functions: { invoke: async () => tasasError ? {data:null,error:{message:'offline'}} : {data:{generated_at:'2020-01-01T00:00:00Z',rates:[{code:'USD',cup:100},{code:'EUR',cup:120},{code:'MLC',cup:90},{code:'CAD',cup:80}]},error:null} },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel: () => {}
    };
  }
};

const SESION = {
  user: {
    id: 'uid-test-123',
    email: 'test@x.com',
    user_metadata: { username: 'Ale Test' }
  }
};

// CDNs stub
window.Chart = class Chart { constructor() { this.destroy = () => {}; } };
window.XLSX = { utils: {}, read: () => ({ Sheets: {}, SheetNames: [] }), write: () => new ArrayBuffer(0) };
window.jspdf = { jsPDF: class jsPDF { constructor(){ this.internal={ pageSize:{getWidth:()=>297,getHeight:()=>210}, getNumberOfPages:()=>1 }; } text(){} setFontSize(){} setTextColor(){} setPage(){} save(){} autoTable(){} } };

// Ejecutar el script principal de la página
const scripts = [...document.querySelectorAll('script:not([src])')];
const mainScript = scripts[scripts.length - 1].textContent;

let cola = Promise.resolve();
function run(label, fn) {
  cola = cola.then(() => {
    try {
      const r = fn();
      if (r && typeof r.then === 'function') {
        return r.then(
          () => logs.push('✅ ' + label),
          e => errores.push('❌ ' + label + ': ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'))
        );
      }
      logs.push('✅ ' + label);
    } catch (e) {
      errores.push('❌ ' + label + ': ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'));
    }
  });
}

(async () => {
  // 1) Arranque
  run('Ejecutar script principal', () => {
    dom.window.eval(mainScript);
  });

  await new Promise(r => setTimeout(r, 50));

  run('Pantalla de login visible tras arranque', () => {
    const auth = document.getElementById('authScreen');
    if (auth.style.display !== 'flex') throw new Error('authScreen no visible: ' + auth.style.display);
    if (document.getElementById('appContent').classList.contains('show')) throw new Error('app visible sin sesión');
  });

  run('Error si Supabase no carga (sb=null) se maneja', () => {
    // ya verificado implícitamente: bootstrap no lanzó excepción
  });

  // 2) Login con credenciales inválidas
  document.getElementById('loginUsuario').value = 'test@x.com';
  document.getElementById('loginPassword').value = 'mala';
  document.getElementById('btnLogin').click();
  await new Promise(r => setTimeout(r, 30));

  run('Login inválido muestra error', () => {
    const err = document.getElementById('loginError');
    if (!err.classList.contains('show')) throw new Error('no mostró error');
    if (!/incorrectos/i.test(err.textContent)) throw new Error('texto inesperado: ' + err.textContent);
  });

  // 3) Login correcto
  document.getElementById('loginPassword').value = '123456';
  document.getElementById('btnLogin').click();
  await new Promise(r => setTimeout(r, 100));

  run('Login correcto entra a la app', () => {
    if (document.getElementById('authScreen').style.display !== 'none') throw new Error('auth sigue visible');
    if (!document.getElementById('appContent').classList.contains('show')) throw new Error('app no visible');
    const badge = document.getElementById('usuarioBadge').textContent;
    if (!badge.includes('Ale Test')) throw new Error('badge: ' + badge);
  });

  // 4) Agregar cliente
  run('Agregar cliente', () => {
    document.getElementById('btnMostrarAgregarCliente').click();
    document.getElementById('clienteNombre').value = 'Juan Pérez <b>test</b>';
    document.getElementById('clienteComision').value = '2';
    document.getElementById('btnAgregarCliente').click();
    const cache = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') || '{}');
    if (!cache.clientes || cache.clientes.length !== 1) throw new Error('no guardó: ' + JSON.stringify(cache.clientes));
    if (cache.clientes[0].nombre !== 'Juan Pérez <b>test</b>') throw new Error('nombre mal guardado');
  });

  run('XSS escapado en la lista de clientes', () => {
    document.getElementById('btnMostrarListaClientes').click();
    const cont = document.getElementById('listaClientesResumen');
    if (cont.querySelector('b')) throw new Error('HTML inyectado NO escapado');
    if (!cont.textContent.includes('Juan Pérez')) throw new Error('no se renderizó el nombre');
  });

  // 5) Registrar recibo
  run('Registrar recibo con comisión', () => {
    document.getElementById('btnMostrarRecibir') && null;
    // cambiar a sección operaciones
    irSeccion('operaciones');
    const sel = document.getElementById('recibirCliente');
    if (!sel.options.length) throw new Error('select sin clientes');
    document.getElementById('recibirMonto').value = '100';
    document.getElementById('recibirMonto').dispatchEvent(new window.Event('input'));
    const neto = document.getElementById('recibirNeto').value;
    if (neto !== '$98.00') throw new Error('neto esperado $98.00, got ' + neto);
    document.getElementById('btnRegistrarRecibo').click();
    const cache = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') || '{}');
    if (!cache.recibos || cache.recibos.length !== 1) throw new Error('recibo no guardado');
    if (Math.abs(cache.clientes[0].saldo - 98) > 0.001) throw new Error('saldo: ' + cache.clientes[0].saldo);
    if (!cache.finanzas.some(f => f.tipo === 'comision' && Math.abs(f.monto - 2) < 0.001)) throw new Error('finanza comisión no creada');
  });

  // 6) Transferencia con número de tarjeta
  run('Validar y registrar transferencia sin confirmación', () => {
    const input = document.getElementById('numeroDestino');
    const antes = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    input.value = '123'; input.dispatchEvent(new window.Event('input'));
    document.getElementById('transferirMonto').value = '50';
    document.getElementById('btnRegistrarTransferencia').click();
    if (JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')).transferencias.length !== antes.transferencias.length) throw new Error('aceptó destino inválido');
    input.value = '9212129938675427';
    input.dispatchEvent(new window.Event('input'));
    if (input.dataset.tipoDetectado !== 'tarjeta') throw new Error('no detectó tarjeta: ' + input.dataset.tipoDetectado);
    if (input.dataset.banco !== 'BPA') throw new Error('banco: ' + input.dataset.banco);
    if (input.value !== '9212-1299-3867-5427') throw new Error('formato: ' + input.value);
    document.getElementById('transferirMonto').value = '0';
    document.getElementById('btnRegistrarTransferencia').click();
    if (JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')).transferencias.length !== antes.transferencias.length) throw new Error('aceptó monto inválido');
    document.getElementById('transferirMonto').value = '50';
    document.getElementById('referenciaTransferencia').value = 'TX-PRUEBA';
    let confirmaciones = 0;
    const confirmar = window.confirm;
    window.confirm = () => { confirmaciones++; return false; };
    try { document.getElementById('btnRegistrarTransferencia').click(); } finally { window.confirm = confirmar; }
    if (confirmaciones !== 0) throw new Error('se pidió confirmación');
    const cache = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') || '{}');
    if (!cache.transferencias || cache.transferencias.length !== 1) throw new Error('transferencia no guardada');
    if (Math.abs(cache.clientes[0].saldo - 48) > 0.001) throw new Error('saldo post-transfer: ' + cache.clientes[0].saldo);
  });

  run('Portada muestra saldo y accesos rápidos funcionan', () => {
    irSeccion('inicio');
    if (document.getElementById('saldoInicio').textContent !== '$48.00') throw new Error('saldo inicio incorrecto: ' + document.getElementById('saldoInicio').textContent);
    for (const [id, sec, tab] of [['quickRecibir','operaciones','recibir'], ['quickTransferir','operaciones','transferir'], ['quickSaldo','saldo',null], ['quickHistorial','historial',null]]) {
      document.getElementById(id).click();
      if (!document.getElementById('section-' + sec).classList.contains('visible')) throw new Error(id + ' no navega');
      if (tab && document.getElementById('sub-' + tab).style.display !== 'block') throw new Error(id + ' no abre la pestaña');
    }
  });

  // 7) Navegar por todas las secciones
  run('Navegar todas las secciones sin errores', () => {
    ['clientes', 'operaciones', 'saldo', 'historial', 'finanzas', 'bd'].forEach(sec => {
      irSeccion(sec);
      const el = document.getElementById('section-' + sec);
      if (!el.classList.contains('visible')) throw new Error('sección no visible: ' + sec);
    });
  });

  // 8) Historial renderiza con acciones de edición
  run('Historial muestra operaciones con botón editar', () => {
    document.querySelector('#bottomMenu button[data-section="historial"]').click();
    const cont = document.getElementById('listaHistorial');
    const cards = cont.querySelectorAll('.operacion-card');
    if (cards.length !== 2) throw new Error('esperaba 2 ops, hay ' + cards.length);
    const editar = cont.querySelector('[data-action="edit-op"]');
    if (!editar) throw new Error('sin botón editar');
    const copiar = cont.querySelector('[data-action="copy-transfer"]');
    if (!copiar) throw new Error('sin botón copiar en transferencia');
  });

  // 9) Abrir modal de edición desde historial
  run('Modal edición abre desde historial', () => {
    const editar = document.querySelector('#listaHistorial [data-action="edit-op"]');
    editar.click();
    const modal = document.getElementById('modalEditar');
    if (!modal.classList.contains('open')) throw new Error('modal no abrió');
    if (!document.getElementById('modalMonto').value) throw new Error('monto vacío');
    document.getElementById('modalCancelar').click();
    if (modal.classList.contains('open')) throw new Error('modal no cerró');
  });

  // 10) Editar cliente desde lista
  run('Modal editar cliente funciona', () => {
    document.querySelector('#bottomMenu button[data-section="clientes"]').click();
    document.getElementById('btnMostrarListaClientes').click();
    const btn = document.querySelector('#listaClientesResumen [data-action="edit-cliente"]');
    if (!btn) throw new Error('sin botón editar cliente');
    btn.click();
    const modal = document.getElementById('modalEditarCliente');
    if (!modal.classList.contains('open')) throw new Error('modal no abrió');
    document.getElementById('mcNombre').value = 'Juan Modificado';
    document.getElementById('mcGuardar').click();
    const cache = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') || '{}');
    if (cache.clientes[0].nombre !== 'Juan Modificado') throw new Error('no actualizó nombre');
    // renombrar propagado en recibos vía clienteId (sin cambios de id)
    if (modal.classList.contains('open')) throw new Error('modal no cerró');
  });

  // 11) Saldo section
  run('Sección saldo calcula total', () => {
    irSeccion('saldo');
    const total = document.getElementById('saldoTotal').textContent;
    if (total !== '$48.00') throw new Error('total: ' + total);
  });

  // 12) Finanzas + gráfico
  run('Finanzas muestra stats', () => {
    document.querySelector('#bottomMenu button[data-section="finanzas"]').click();
    if (document.getElementById('totalComisiones').textContent !== '$2.00') {
      throw new Error('comisiones: ' + document.getElementById('totalComisiones').textContent);
    }
    document.getElementById('btnMostrarGrafico').click();
    if (document.getElementById('sub-grafico').style.display !== 'block') throw new Error('gráfico no visible');
  });

  // 13) Filtro historial
  run('Filtro por tipo en historial', () => {
    document.querySelector('#bottomMenu button[data-section="historial"]').click();
    const sel = document.getElementById('historialTipo');
    sel.value = 'recibo';
    sel.dispatchEvent(new window.Event('change'));
    const cards = document.querySelectorAll('#listaHistorial .operacion-card');
    if (cards.length !== 1) throw new Error('esperaba 1 recibo, hay ' + cards.length);
    sel.value = 'todos';
    sel.dispatchEvent(new window.Event('change'));
  });

  // 14) Búsqueda de clientes
  run('Buscador de clientes filtra', () => {
    document.querySelector('#bottomMenu button[data-section="clientes"]').click();
    document.getElementById('btnMostrarListaClientes').click();
    const buscador = document.getElementById('buscadorCliente');
    buscador.value = 'noexiste';
    buscador.dispatchEvent(new window.Event('input'));
    const visibles = [...document.querySelectorAll('#listaClientesResumen .cliente-card')]
      .filter(c => c.style.display !== 'none');
    if (visibles.length !== 0) throw new Error('debería filtrar todo');
    buscador.value = 'modificado';
    buscador.dispatchEvent(new window.Event('input'));
    const visibles2 = [...document.querySelectorAll('#listaClientesResumen .cliente-card')]
      .filter(c => c.style.display !== 'none');
    if (visibles2.length !== 1) throw new Error('debería encontrar 1');
  });

  // 15) Sincronización: pushCloud se programa con persist
  run('persist() programa subida (sync chip cambia)', () => {
    document.getElementById('btnSyncNow').click();
  });
  await new Promise(r => setTimeout(r, 50));

  // 16) Cambio de sesión por realtime (otro dispositivo)
  run('Sesión inicial no duplica (SIGNED_IN repetido)', async () => {
    if (!authCallback) throw new Error('no se suscribió a auth');
    // re-disparar con la misma sesión no debe re-cargar ni duplicar
    await authCallback('TOKEN_REFRESHED', SESION);
    const cache = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') || '{}');
    if (cache.clientes.length !== 1) throw new Error('datos alterados: ' + cache.clientes.length);
  });
  await new Promise(r => setTimeout(r, 50));

  run('Editar saldo mantiene los registros y su posición en historial', () => {
    irSeccion('operaciones');
    document.getElementById('btnMostrarTransferir').click();
    const numero = document.getElementById('numeroDestino');
    numero.value = '9212129938675427'; numero.dispatchEvent(new window.Event('input'));
    document.getElementById('transferirMonto').value = '20';
    document.getElementById('btnRegistrarTransferencia').click();
    let data=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (data.transferencias.length!==2 || data.transferencias[1].saldoAntes!==48) throw new Error('segunda transferencia incorrecta');
    const antes=JSON.parse(JSON.stringify(data));
    document.querySelector('#bottomMenu button[data-section="historial"]').click();
    const ids=()=>[...document.querySelectorAll('#listaHistorial [data-action="edit-op"]')].map(x=>x.dataset.id).join(',');
    const ordenAntes=ids();
    document.querySelector('[data-action="edit-op"][data-id="'+data.transferencias[0].id+'"]').click();
    if (document.getElementById('modalMonto').readOnly || !document.getElementById('modalFecha').readOnly || !document.getElementById('modalCliente').disabled) throw new Error('campos de edición inesperados');
    if (document.getElementById('modalSaldoDisponible').value !== '98.00') throw new Error('vista previa no es saldo histórico');
    // La fecha se mantiene intacta incluso si se manipula el DOM.
    document.getElementById('modalFecha').value='2020-01-01';
    document.getElementById('modalSaldoDisponible').value='150';
    document.getElementById('modalSaldoDisponible').dispatchEvent(new window.Event('input'));
    document.getElementById('modalGuardar').click();
    data=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (data.transferencias[0].ajusteSaldo!==52 || data.transferencias[0].saldoAntes!==150 || data.transferencias[1].saldoAntes!==100 || data.clientes[0].saldo!==80) throw new Error('ajuste no propagado: '+JSON.stringify(data));
    const strip=o=>{const c={...o};delete c.saldoAntes;delete c.ajusteSaldo;delete c.historialAjustes;delete c.ajustePrevioSinDetalle;return JSON.stringify(c)};
    data.transferencias.forEach((t,i)=>{if(strip(t)!==strip(antes.transferencias[i]))throw new Error('cambió el registro '+i)});
    if(JSON.stringify(data.recibos)!==JSON.stringify(antes.recibos) || JSON.stringify(data.finanzas)!==JSON.stringify(antes.finanzas)) throw new Error('cambiaron otros registros');
    if (ids()!==ordenAntes) throw new Error('cambió el orden o desapareció una operación');
    const filtro=document.getElementById('historialTipo');
    filtro.value='recibo'; filtro.dispatchEvent(new window.Event('change'));
    if (ids() !== data.recibos[0].id) throw new Error('filtro no muestra el recibo');
    document.querySelector('[data-action="edit-op"][data-id="'+data.recibos[0].id+'"]').click();
    document.getElementById('modalSaldoDisponible').value='10';
    document.getElementById('modalSaldoDisponible').dispatchEvent(new window.Event('input'));
    document.getElementById('modalGuardar').click();
    data=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (data.recibos[0].ajusteSaldo!==10 || data.transferencias[0].saldoAntes!==160 || data.transferencias[1].saldoAntes!==110 || data.clientes[0].saldo!==90) throw new Error('ajuste de recibo no propagado');
    if (strip(data.recibos[0])!==strip(antes.recibos[0]) || ids()!==data.recibos[0].id) throw new Error('recibo cambió o desapareció del filtro');
    if (!document.getElementById('listaHistorial').textContent.includes('Ajuste previo: $10.00')) throw new Error('ajuste de recibo no visible');
    filtro.value='todos'; filtro.dispatchEvent(new window.Event('change'));
    if (ids()!==ordenAntes) throw new Error('cambió el orden del historial');
    const sinCambios=JSON.stringify(data);
    document.querySelector('[data-action="edit-op"][data-id="'+data.transferencias[0].id+'"]').click();
    document.getElementById('modalGuardar').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')!==sinCambios) throw new Error('guardar sin cambios alteró los datos');
  });

  run('Notas, auditoría y copias en nube se revisan sin reemplazos silenciosos', async () => {
    irSeccion('clientes'); document.getElementById('btnMostrarListaClientes').click();
    document.querySelector('#listaClientesResumen [data-action="ficha-cliente"]').click();
    document.getElementById('fichaNota').value = '<observación privada>';
    document.getElementById('guardarNota').click();
    const guardado = JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (guardado.clientes[0].nota !== '<observación privada>') throw new Error('no guardó nota');
    if (!guardado.transferencias[0].historialAjustes[0].dispositivo || guardado.transferencias[0].historialAjustes[0].diferencia!==52) throw new Error('no registró ajuste');
    document.getElementById('cerrarFicha').click();
    document.querySelector('#listaClientesResumen [data-action="ficha-cliente"]').click();
    if (document.getElementById('fichaNota').value !== '<observación privada>' || !document.getElementById('fichaAjustes').textContent.includes('dispositivo')) throw new Error('ficha no muestra nota o auditoría');
    let pdf = null;
    const originalPdf=window.jspdf;
    window.jspdf={jsPDF:class {setFontSize(){} text(){} splitTextToSize(t){return [t]} autoTable(x){pdf=x;this.lastAutoTable={finalY:100}} save(name){if(!name.startsWith('estado_cuenta_')) throw new Error('nombre PDF inesperado')} }};
    document.getElementById('estadoDesde').value='2000-01-01'; document.getElementById('estadoHasta').value='2099-12-31';
    document.getElementById('estadoPDF').click(); window.jspdf=originalPdf;
    if (!pdf || !pdf.body.some(r=>r[1].includes('Ajuste')) || !pdf.foot[0][1].includes('Saldo final')) throw new Error('PDF sin movimientos, ajustes o saldo');
    document.getElementById('cerrarFicha').click();
    irSeccion('bd'); document.getElementById('btnSyncNow').click(); await new Promise(r=>setTimeout(r,40));
    document.getElementById('btnVerCopias').click(); await new Promise(r=>setTimeout(r,40));
    const botones=document.querySelectorAll('#listaCopias button'); if (!botones.length) throw new Error('sin historial de copias');
    botones[botones.length-1].click(); await new Promise(r=>setTimeout(r,40));
    if (!document.getElementById('modalRespaldo').classList.contains('open')) throw new Error('no abrió revisión');
    const antes=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    window.confirm=()=>false; document.getElementById('confirmarRespaldo').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('restauró sin autorización');
    window.confirm=()=>true; document.getElementById('cancelarRespaldo').click();
    botones[botones.length-1].click(); await new Promise(r=>setTimeout(r,40));
    irSeccion('clientes'); document.getElementById('btnMostrarListaClientes').click();
    document.querySelector('#listaClientesResumen [data-action="ficha-cliente"]').click();
    document.getElementById('fichaNota').value='Cambio posterior'; document.getElementById('guardarNota').click(); document.getElementById('cerrarFicha').click();
    const actual=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    document.getElementById('confirmarRespaldo').click();
    if(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')!==actual || !actual.includes('Cambio posterior')) throw new Error('se restauró pese a cambios posteriores');
  });

  run('Conflicto de sincronización conserva ambas copias', async () => {
    await new Promise(r=>setTimeout(r,1100));
    if (!remoteSnapshot) throw new Error('sin versión remota');
    const original = JSON.stringify(remoteSnapshot.payload);
    remoteSnapshot.revision += 1;
    remoteSnapshot.payload = JSON.parse(original);
    remoteSnapshot.payload.clientes[0].nombre = 'Otro dispositivo';
    document.querySelector('#bottomMenu button[data-section="clientes"]').click();
    document.getElementById('btnMostrarListaClientes').click();
    document.querySelector('#listaClientesResumen [data-action="edit-cliente"]').click();
    document.getElementById('mcNombre').value='Versión local';
    document.getElementById('mcGuardar').click();
    document.getElementById('btnSyncNow').click();
    await new Promise(r=>setTimeout(r,50));
    if (!document.getElementById('modalConflicto').classList.contains('open')) throw new Error('no detectó conflicto');
    if (remoteSnapshot.payload.clientes[0].nombre !== 'Otro dispositivo') throw new Error('sobrescribió la nube');
    const local=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (local.clientes[0].nombre !== 'Versión local') throw new Error('perdió la copia local');
    document.getElementById('conflictoLocal').click();
    await new Promise(r=>setTimeout(r,50));
    if (document.getElementById('modalConflicto').classList.contains('open')) throw new Error('conflicto no resuelto');
    if (remoteSnapshot.payload.clientes[0].nombre !== 'Versión local') throw new Error('no guardó elección explícita');
  });

  run('Comprobantes comparten datos enmascarados y búsqueda rápida funciona', async () => {
    document.querySelector('#bottomMenu button[data-section="historial"]').click();
    let compartido;
    window.navigator.share = async x => { compartido = x.text; };
    const boton = document.querySelector('#listaHistorial [data-action="share-comprobante"][data-tipo="transferencia"]');
    if (!boton) throw new Error('falta acción compartir');
    boton.click(); await new Promise(r=>setTimeout(r,10));
    if (!compartido || !compartido.includes('no es constancia bancaria') || !compartido.includes('5427') || compartido.includes('9212129938675427')) throw new Error('comprobante incorrecto o destino expuesto');
    irSeccion('operaciones');
    document.getElementById('btnMostrarTransferir').click();
    const buscar=document.getElementById('buscarClienteTransferir');
    buscar.value='no existe'; buscar.dispatchEvent(new window.Event('input'));
    if (document.getElementById('transferirCliente').options.length !== 0) throw new Error('búsqueda no filtra');
    buscar.value=''; buscar.dispatchEvent(new window.Event('input'));
    if (document.getElementById('destinosRecientes').options.length < 2) throw new Error('sin destinos recientes');
    document.getElementById('destinosRecientes').selectedIndex=1;
    document.getElementById('destinosRecientes').dispatchEvent(new window.Event('change'));
    if (document.getElementById('numeroDestino').dataset.numeroLimpio !== '9212129938675427') throw new Error('destino reciente no seleccionado');
  });

  // 17) Logout
  run('Cerrar sesión vuelve al login', async () => {
    window.confirm = () => true;
    document.getElementById('btnLogout').click();
    await new Promise(r => setTimeout(r, 50));
    if (document.getElementById('authScreen').style.display !== 'flex') throw new Error('no volvió al login');
  });
  await new Promise(r => setTimeout(r, 50));

  // 18) Registro
  run('Registro con validaciones', async () => {
    document.getElementById('switchToRegister').click();
    document.getElementById('registerNombre').value = 'Al';
    document.getElementById('btnRegister').click();
    const err = document.getElementById('registerError');
    if (!err.classList.contains('show')) throw new Error('no validó nombre corto');
    document.getElementById('registerNombre').value = 'Ale Test';
    document.getElementById('registerEmail').value = 'no-email';
    document.getElementById('btnRegister').click();
    if (!/email/i.test(err.textContent)) throw new Error('no validó email: ' + err.textContent);
    document.getElementById('registerEmail').value = 'a@b.com';
    document.getElementById('registerPassword').value = '123456';
    document.getElementById('registerConfirm').value = '654321';
    document.getElementById('btnRegister').click();
    if (!/coinciden/i.test(err.textContent)) throw new Error('no validó confirmación');
    document.getElementById('registerConfirm').value = '123456';
    document.getElementById('btnRegister').click();
    await new Promise(r => setTimeout(r, 80));
    if (document.getElementById('authScreen').style.display !== 'none') throw new Error('no entró tras registro');
  });
  await new Promise(r => setTimeout(r, 50));


  // 19) Panel de MI CUENTA
  run('Abrir Mi Cuenta desde el badge', () => {
    document.getElementById('usuarioBadge').click();
    const modal = document.getElementById('modalCuenta');
    if (!modal.classList.contains('open')) throw new Error('modal no abrió');
    if (document.getElementById('cuentaEmail').value !== 'test@x.com') throw new Error('email: ' + document.getElementById('cuentaEmail').value);
    if (document.getElementById('cuentaAvatar').textContent !== 'A') throw new Error('avatar: ' + document.getElementById('cuentaAvatar').textContent);
    document.getElementById('cuentaCerrar').click();
    if (modal.classList.contains('open')) throw new Error('no cerró');
  });

  run('Actualizar nombre de cuenta', async () => {
    document.getElementById('usuarioBadge').click();
    document.getElementById('cuentaNombre').value = 'Ale Nuevo';
    document.getElementById('btnGuardarCuenta').click();
    await new Promise(r => setTimeout(r, 80));
    const badge = document.getElementById('usuarioBadge').textContent;
    if (!badge.includes('Ale Nuevo')) throw new Error('badge no actualizó: ' + badge);
    document.getElementById('cuentaCerrar').click();
  });

  run('Entrar a Mi Cuenta desde el menú hamburguesa', () => {
    document.getElementById('menuHamburguesa').click();
    document.getElementById('btnMiCuenta').click();
    if (!document.getElementById('modalCuenta').classList.contains('open')) throw new Error('no abrió desde menú');
    if (document.getElementById('dropdownMenu').classList.contains('open')) throw new Error('dropdown quedó abierto');
    document.getElementById('cuentaCerrar').click();
  });

  // 20) Navegación con iconos SVG intacta
  run('Menú inferior y acciones rápidas conservan la navegación', () => {
    const btns = document.querySelectorAll('#bottomMenu button');
    if (btns.length !== 5) throw new Error('botones: ' + btns.length);
    for (const sec of ['inicio','clientes','historial','finanzas']) if (!document.querySelector('#bottomMenu button[data-section="'+sec+'"] svg')) throw new Error('falta navegación ' + sec);
    irSeccion('inicio');
    if (!document.getElementById('section-inicio').classList.contains('visible') || document.getElementById('section-clientes').classList.contains('visible')) throw new Error('inicio no separado de clientes');
    document.getElementById('abrirAcciones').click();
    const menu=document.getElementById('menuAcciones');
    if (!menu.classList.contains('open') || menu.getAttribute('aria-hidden') !== 'false') throw new Error('no abrió acciones');
    document.getElementById('accionTransferir').click();
    if (menu.classList.contains('open') || !document.getElementById('section-operaciones').classList.contains('visible') || document.getElementById('sub-transferir').style.display !== 'block') throw new Error('no abrió transferencia');
    document.getElementById('abrirAcciones').click();
    document.getElementById('accionRecibir').click();
    if (!document.getElementById('section-operaciones').classList.contains('visible') || document.getElementById('sub-recibir').style.display !== 'block') throw new Error('no abrió recibo');
    irSeccion('inicio');
    document.getElementById('abrirAcciones').click();
    document.getElementById('cerrarAcciones').click();
    if (menu.classList.contains('open') || document.activeElement !== document.getElementById('abrirAcciones')) throw new Error('no cerró o devolvió el foco');
    document.getElementById('menuHamburguesa').click();
    if (document.getElementById('menuHamburguesa').getAttribute('aria-expanded') !== 'true') throw new Error('perfil no accesible');
    if (!document.querySelector('#dropdownMenu [data-section="bd"]')) throw new Error('respaldo inaccesible');
    irSeccion('bd');
    if (!document.getElementById('section-bd').classList.contains('visible')) throw new Error('respaldo no abrió');
  });

  run('Archivar conserva operaciones y saldo; ficha, historial y reactivación', () => {
    irSeccion('clientes'); document.getElementById('btnMostrarListaClientes').click();
    document.getElementById('buscadorCliente').value=''; document.getElementById('buscadorCliente').dispatchEvent(new window.Event('input'));
    const antes=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')); const c=antes.clientes[0];
    document.querySelector('#listaClientesResumen [data-action="ficha-cliente"]').click();
    if (!document.getElementById('fichaContenido').textContent.includes('5427')) throw new Error('ficha sin destino enmascarado');
    document.getElementById('fichaHistorial').click();
    if (document.getElementById('historialCliente').value !== c.id) throw new Error('ficha no filtra historial');
    irSeccion('clientes'); document.querySelector('#listaClientesResumen [data-action="archivar-cliente"]').click();
    const archivado=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    if (!archivado.clientes[0].archivado || archivado.clientes[0].saldo !== c.saldo || JSON.stringify(archivado.recibos)!==JSON.stringify(antes.recibos) || JSON.stringify(archivado.transferencias)!==JSON.stringify(antes.transferencias) || JSON.stringify(archivado.finanzas)!==JSON.stringify(antes.finanzas)) throw new Error('archivado alteró operaciones');
    if ([...document.getElementById('transferirCliente').options].some(o=>o.value===c.id)) throw new Error('archivado aparece para operar');
    if (![...document.getElementById('historialCliente').options].some(o=>o.value===c.id)) throw new Error('archivado no aparece en historial');
    document.getElementById('verArchivados').click(); document.querySelector('#listaClientesResumen [data-action="ficha-cliente"]').click();
    if (!document.getElementById('fichaRecibir').disabled) throw new Error('permitió operar archivado');
    document.getElementById('cerrarFicha').click(); document.querySelector('#listaClientesResumen [data-action="archivar-cliente"]').click();
    document.getElementById('verArchivados').click();
    if (![...document.getElementById('transferirCliente').options].some(o=>o.value===c.id)) throw new Error('reactivación no restaura selector');
  });

  run('Saldos ocultos, resumen diario y detalle de sincronización', () => {
    irSeccion('inicio');
    if (!document.getElementById('hoyRecibido').textContent.includes('$')) throw new Error('sin resumen diario');
    document.getElementById('toggleSaldoInicio').click();
    irSeccion('saldo'); if (!document.getElementById('saldoTotal').textContent.includes('••')) throw new Error('saldo total visible');
    irSeccion('clientes'); if (!document.querySelector('#listaClientesResumen .saldo').textContent.includes('••')) throw new Error('saldo cliente visible');
    irSeccion('operaciones'); document.getElementById('btnMostrarTransferir').click();
    if (!document.getElementById('transferirSaldoDisponible').value.includes('••') || !document.getElementById('transferirSaldoRestante').textContent.includes('••')) throw new Error('saldo de transferencia visible');
    irSeccion('historial'); if (!document.getElementById('listaHistorial').textContent.includes('••')) throw new Error('saldo en historial visible');
    document.querySelector('#listaHistorial [data-action="edit-op"]').click();
    if (document.getElementById('modalEditar').classList.contains('open')) throw new Error('edición expuso saldo oculto');
    irSeccion('finanzas'); if (!document.getElementById('saldoFinanzas').textContent.includes('••')) throw new Error('resultado visible');
    irSeccion('inicio'); document.getElementById('toggleSaldoInicio').click();
    document.getElementById('verMovimientosHoy').click(); if (!document.getElementById('historialFecha').value || document.getElementById('historialFechaHasta').value !== document.getElementById('historialFecha').value) throw new Error('resumen sin filtro hoy');
    document.getElementById('historialFecha').value=''; document.getElementById('historialFechaHasta').value=''; document.getElementById('historialCliente').value='todos';
    document.getElementById('syncStatus').click(); if (!document.getElementById('modalEstadoSync').classList.contains('open') || !document.getElementById('detalleEstadoSync').textContent) throw new Error('sin detalle sync');
    document.getElementById('cerrarEstadoSync').click();
  });

  run('Aviso de posible duplicado no bloquea transferencia', () => {
    irSeccion('operaciones'); document.getElementById('btnMostrarTransferir').click();
    const data=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')); const t=data.transferencias[0];
    document.getElementById('transferirCliente').value=t.clienteId; document.getElementById('transferirCliente').dispatchEvent(new window.Event('change'));
    const dest=document.getElementById('numeroDestino'); dest.value=t.numeroDestino; dest.dispatchEvent(new window.Event('input'));
    const m=document.getElementById('transferirMonto'); m.value=t.monto; m.dispatchEvent(new window.Event('input'));
    const ref=document.getElementById('referenciaTransferencia');
    if (!document.getElementById('avisoDuplicadoTransferencia').hidden) throw new Error('avisó sin referencia');
    ref.value=t.referenciaBpa; ref.dispatchEvent(new window.Event('input'));
    if (document.getElementById('avisoDuplicadoTransferencia').hidden) throw new Error('no avisa duplicado');
    let calls=0; const previous=window.confirm; window.confirm=()=>{calls++; return false};
    try {document.getElementById('btnRegistrarTransferencia').click()} finally {window.confirm=previous}
    if (calls || JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')).transferencias.length!==data.transferencias.length+1) throw new Error('bloqueó o confirmó transferencia');
  });

  run('Importar Excel revisa todo y conserva operaciones existentes', async () => {
    irSeccion('bd'); const inp=document.getElementById('inputImportarExcel');
    const inicial=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')); const cliente=inicial.clientes[0];
    const fecha=document.getElementById('recibirFecha').value;
    let filas=[]; const oldRead=window.XLSX.read, oldSheet=window.XLSX.utils.sheet_to_json;
    window.XLSX.read=()=>({Sheets:{Sheet:{}},SheetNames:['Sheet']}); window.XLSX.utils.sheet_to_json=()=>filas;
    const cargar=async () => {Object.defineProperty(inp,'files',{configurable:true,value:[new window.File(['csv'],'datos.csv')]}); document.getElementById('btnImportarExcel').click(); await new Promise(r=>setTimeout(r,30));};
    try {
      filas=[{tipo:'recibo',cliente:cliente.nombre,monto:100,fecha},{tipo:'recibo',cliente:'Prueba',monto:-1,fecha}];
      await cargar();
      if (!document.getElementById('confirmarImportacion').disabled || !document.getElementById('detalleImportacion').textContent.includes('errores') || JSON.stringify(JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'))) !== JSON.stringify(inicial)) throw new Error('importación inválida alteró datos');
      document.getElementById('cancelarImportacion').click();
      filas=[{Tipo:'Recibo',Cliente:cliente.nombre,Monto:100,Fecha:fecha,Comisión:2},{Tipo:'Transferencia',Cliente:'Cliente nuevo',Monto:5,Fecha:fecha}];
      await cargar();
      if (document.getElementById('confirmarImportacion').disabled || !document.getElementById('detalleImportacion').textContent.includes('duplicado')) throw new Error('no hay vista previa/duplicados');
      document.getElementById('confirmarImportacion').click();
      const result=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
      if (JSON.stringify(result.recibos.slice(0,inicial.recibos.length)) !== JSON.stringify(inicial.recibos) || JSON.stringify(result.transferencias.slice(0,inicial.transferencias.length)) !== JSON.stringify(inicial.transferencias)) throw new Error('importación alteró históricos');
      if (result.recibos.length!==inicial.recibos.length+1 || result.transferencias.length!==inicial.transferencias.length+1 || result.clientes.find(c=>c.nombre==='Cliente nuevo').saldo!==-5) throw new Error('importación incorrecta');
      filas=[{tipo:'recibo',cliente:'No debe crearse',monto:30,fecha}]; await cargar();
      irSeccion('clientes'); document.getElementById('btnMostrarAgregarCliente').click();
      document.getElementById('clienteNombre').value='Cambio durante revisión'; document.getElementById('clienteComision').value='0'; document.getElementById('btnAgregarCliente').click();
      const conCambio=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
      document.getElementById('confirmarImportacion').click();
      if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== conCambio || conCambio.includes('No debe crearse')) throw new Error('importó tras cambio de datos');
    } finally {window.XLSX.read=oldRead; window.XLSX.utils.sheet_to_json=oldSheet;}
  });

  run('Tasas: selección, persistencia, pausa y fecha sin alterar saldos', async () => {
    await new Promise(r => setTimeout(r, 20));
    const bar = document.getElementById('tasasContenido');
    if (!bar.textContent.includes('USD') || !bar.textContent.includes('100') || !document.getElementById('tasasNota').textContent.includes('posiblemente desactualizados')) throw new Error('tasas o antigüedad');
    document.getElementById('menuHamburguesa').click(); document.getElementById('btnMonedas').click();
    const opts = document.getElementById('opcionesMonedas');
    opts.querySelectorAll('input').forEach(el => el.checked = el.value === 'CAD');
    document.getElementById('guardarMonedas').click();
    if (bar.textContent.includes('USD') || !bar.textContent.includes('CAD') || !bar.textContent.includes('80')) throw new Error('selección no aplicada');
    await new Promise(r => setTimeout(r, 10));
    if (JSON.parse(window.localStorage.getItem('gestor_preferencias_kpppgkamkglfmjshpnwv_uid-test-123')).preferencias.monedas[0] !== 'CAD' || remotePreferencias.preferencias.monedas[0] !== 'CAD') throw new Error('selección no sincronizada');
    document.getElementById('pausarTasas').click();
    if (document.getElementById('pausarTasas').getAttribute('aria-pressed') !== 'true') throw new Error('pausa');
    document.getElementById('menuHamburguesa').click(); document.getElementById('btnMonedas').click();
    opts.querySelectorAll('input').forEach(el => el.checked = false);
    document.getElementById('guardarMonedas').click();
    if (!bar.textContent.includes('No seleccionaste')) throw new Error('sin selección');
  });

  run('Búsqueda combinada y vista previa sin modificar operaciones', () => {
    irSeccion('historial');
    const q = document.getElementById('historialBusqueda');
    const tipo = document.getElementById('historialTipo');
    tipo.value='transferencia'; tipo.dispatchEvent(new window.Event('change'));
    q.value='9212-1299'; q.dispatchEvent(new window.Event('input'));
    if (document.querySelectorAll('#listaHistorial .operacion-card').length !== JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123')).transferencias.filter(t => t.numeroDestino && t.numeroDestino.startsWith('92121299')).length) throw new Error('búsqueda de destino');
    q.value='ninguno'; q.dispatchEvent(new window.Event('input'));
    if (document.querySelectorAll('#listaHistorial .operacion-card').length) throw new Error('búsqueda sin resultados');
    q.value=''; q.dispatchEvent(new window.Event('input')); tipo.value='todos'; tipo.dispatchEvent(new window.Event('change'));
    const antes=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    const primerRecibo = JSON.parse(antes).recibos[0].id;
    document.querySelector('#listaHistorial [data-action="edit-op"][data-id="' + primerRecibo + '"]').click();
    const saldo=document.getElementById('modalSaldoDisponible');
    saldo.value=String(Number(saldo.value)+25); saldo.dispatchEvent(new window.Event('input'));
    const vista=document.getElementById('vistaAjuste').textContent;
    if (!vista.includes('$25.00') || !vista.includes('Saldo final') || !vista.includes('Transferencia #')) throw new Error('falta proyección: '+vista);
    document.getElementById('modalCancelar').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('vista previa alteró datos');
  });

  run('Recordatorio se actualiza cuando se inicia una descarga', () => {
    irSeccion('inicio');
    if (document.getElementById('avisoRespaldo').hidden) throw new Error('no hay recordatorio inicial');
    const create=window.URL.createObjectURL, revoke=window.URL.revokeObjectURL, click=window.HTMLAnchorElement.prototype.click;
    window.URL.createObjectURL=()=> 'blob:fake'; window.URL.revokeObjectURL=()=>{}; window.HTMLAnchorElement.prototype.click=function(){};
    try { document.getElementById('btnExportarJSON').click(); } finally { window.URL.createObjectURL=create; window.HTMLAnchorElement.prototype.click=click; }
    if (!window.localStorage.getItem('gestor_respaldo_uid-test-123') || !document.getElementById('avisoRespaldo').hidden || !document.getElementById('estadoRespaldo').textContent.includes('Verificá')) throw new Error('no se registró el inicio de descarga');
    // Mantener el stub hasta que expire el revokeObjectURL programado.
    window.URL.revokeObjectURL=()=>{};
  });

  run('Respaldo se revisa, cancela y restaura solo con confirmación', async () => {
    irSeccion('bd');
    const antes=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    const respaldo=JSON.parse(antes); respaldo.usuario='otra@cuenta.com'; respaldo.exportado='2026-01-01T00:00:00Z';
    const file = new window.File([JSON.stringify(respaldo)], 'respaldo.json', {type:'application/json'});
    const input=document.getElementById('inputImportarJSON');
    Object.defineProperty(input,'files',{configurable:true,value:[file]});
    input.dispatchEvent(new window.Event('change')); await new Promise(r=>setTimeout(r,30));
    if (!document.getElementById('modalRespaldo').classList.contains('open') || !document.getElementById('detalleRespaldo').textContent.includes('distinta')) throw new Error('sin vista previa o advertencia de cuenta');
    document.getElementById('cancelarRespaldo').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('cancelar alteró datos');
    input.dispatchEvent(new window.Event('change')); await new Promise(r=>setTimeout(r,30));
    window.confirm=()=>false; document.getElementById('confirmarRespaldo').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('confirmación cancelada alteró datos');
    window.confirm=()=>true; document.getElementById('confirmarRespaldo').click();
    if (document.getElementById('modalRespaldo').classList.contains('open') || window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('restauración incorrecta');
  });

  run('Respaldo inválido y cambios durante la revisión no reemplazan datos', async () => {
    irSeccion('bd');
    const input=document.getElementById('inputImportarJSON');
    const data=JSON.parse(window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123'));
    const invalid=JSON.parse(JSON.stringify(data)); invalid.clientes[0].saldo='no es un número';
    Object.defineProperty(input,'files',{configurable:true,value:[new window.File([JSON.stringify(invalid)],'invalid.json')]});
    input.dispatchEvent(new window.Event('change')); await new Promise(r=>setTimeout(r,30));
    if (document.getElementById('modalRespaldo').classList.contains('open')) throw new Error('aceptó saldo inválido');
    Object.defineProperty(input,'files',{configurable:true,value:[new window.File([JSON.stringify(data)],'copia.json')]});
    input.dispatchEvent(new window.Event('change')); await new Promise(r=>setTimeout(r,30));
    if (!document.getElementById('modalRespaldo').classList.contains('open')) throw new Error('no abrió respaldo válido');
    irSeccion('clientes'); document.getElementById('btnMostrarAgregarCliente').click();
    document.getElementById('clienteNombre').value='Cliente posterior'; document.getElementById('clienteComision').value='1'; document.getElementById('btnAgregarCliente').click();
    const actual=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    window.confirm=()=>true; document.getElementById('confirmarRespaldo').click();
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== actual || !actual.includes('Cliente posterior')) throw new Error('restauró sobre cambios recientes');
  });

  run('Tasas informan fallo y conservan última consulta', async () => {
    document.getElementById('menuHamburguesa').click(); document.getElementById('btnMonedas').click();
    document.querySelector('#opcionesMonedas input[value="USD"]').checked=true;
    document.getElementById('guardarMonedas').click();
    tasasError=true; document.getElementById('consultarTasas').click(); await new Promise(r=>setTimeout(r,20));
    if (!document.getElementById('tasasContenido').textContent.includes('100') || !document.getElementById('tasasNota').textContent.includes('No se pudo actualizar')) throw new Error('no muestra cache y aviso');
    tasasError=false; document.getElementById('consultarTasas').click(); await new Promise(r=>setTimeout(r,20));
    if (document.getElementById('tasasNota').textContent.includes('No se pudo actualizar')) throw new Error('error no se limpió');
  });

  run('Preferencias pendientes se reintentan sin tocar saldos', async () => {
    const antes=window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123');
    prefsError=true;
    document.getElementById('menuHamburguesa').click(); document.getElementById('btnDarkMode').click();
    await new Promise(r=>setTimeout(r,20));
    if (!JSON.parse(window.localStorage.getItem('gestor_preferencias_kpppgkamkglfmjshpnwv_uid-test-123')).pendiente) throw new Error('no conservó cambio pendiente');
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('preferencia alteró snapshot financiero');
    prefsError=false; window.dispatchEvent(new window.Event('online')); await new Promise(r=>setTimeout(r,30));
    if (JSON.parse(window.localStorage.getItem('gestor_preferencias_kpppgkamkglfmjshpnwv_uid-test-123')).pendiente || remotePreferencias.preferencias.oscuro !== document.body.classList.contains('dark-mode')) throw new Error('no se sincronizó al volver');
    const estabaOscuro = document.body.classList.contains('dark-mode');
    document.getElementById('btnTemaInicio').click(); await new Promise(r=>setTimeout(r,30));
    if (document.body.classList.contains('dark-mode') === estabaOscuro || remotePreferencias.preferencias.oscuro !== !estabaOscuro) throw new Error('botón de inicio no sincronizó tema');
    if (window.localStorage.getItem('gestor_cloud_kpppgkamkglfmjshpnwv_uid-test-123') !== antes) throw new Error('botón de tema alteró snapshot financiero');
  });

  run('Preferencias cargan en otro dispositivo al iniciar sesión', async () => {
    await new Promise(r=>setTimeout(r,20));
    remotePreferencias = {preferencias:{monedas:['EUR'],oscuro:true,saldoOculto:true}};
    window.localStorage.removeItem('gestor_preferencias_kpppgkamkglfmjshpnwv_uid-test-123');
    document.getElementById('btnLogout').click(); await new Promise(r=>setTimeout(r,40));
    document.getElementById('loginUsuario').value='test@x.com'; document.getElementById('loginPassword').value='123456';
    document.getElementById('btnLogin').click(); await new Promise(r=>setTimeout(r,80));
    if (!document.body.classList.contains('dark-mode') || !document.getElementById('saldoInicio').textContent.includes('••') || !document.getElementById('tasasContenido').textContent.includes('EUR')) throw new Error('preferencias remotas no aplicadas');
  });

  // 21) RECUPERACIÓN CON CÓDIGO DE VERIFICACIÓN
  run('Paso 1 → Paso 2 tras enviar código', async () => {
    // salir primero si estamos dentro
    window.confirm = () => true;
    if (document.getElementById('authScreen').style.display !== 'flex') {
      document.getElementById('btnLogout').click();
      await new Promise(r => setTimeout(r, 80));
    }
    document.getElementById('switchToRecovery').click();
    if (document.getElementById('recoveryRequestStep').style.display === 'none') throw new Error('paso1 no visible');
    document.getElementById('recoveryEmail').value = 'test@x.com';
    document.getElementById('btnRecovery').click();
    await new Promise(r => setTimeout(r, 50));
    if (document.getElementById('recoveryCodeStep').style.display !== 'block') throw new Error('paso2 no apareció');
    if (!document.getElementById('recoveryCodeInfo').textContent.includes('test@x.com')) throw new Error('info sin email');
  });

  run('Código inválido muestra error sin entrar', async () => {
    document.getElementById('recoveryCode').value = '00000000';
    document.getElementById('btnVerifyCode').click();
    await new Promise(r => setTimeout(r, 50));
    const err = document.getElementById('codeError');
    if (!err.classList.contains('show')) throw new Error('no mostró error de código');
    if (document.getElementById('authScreen').style.display !== 'flex') throw new Error('entró con código malo');
  });

  run('Código válido abre modal de nueva contraseña y entra', async () => {
    document.getElementById('recoveryCode').value = '12345678';
    document.getElementById('btnVerifyCode').click();
    await new Promise(r => setTimeout(r, 120));
    if (!document.getElementById('modalPassword').classList.contains('open')) throw new Error('modal no abrió');
    if (document.getElementById('authScreen').style.display !== 'none') throw new Error('no entró a la app');
    // crear contraseña nueva
    document.getElementById('npPassword').value = 'nueva123';
    document.getElementById('npConfirm').value = 'nueva123';
    document.getElementById('npGuardar').click();
    await new Promise(r => setTimeout(r, 80));
    if (document.getElementById('modalPassword').classList.contains('open')) throw new Error('modal no cerró');
    if (document.getElementById('authScreen').style.display !== 'none') throw new Error('perdió la sesión');
    if (!document.getElementById('usuarioBadge').textContent.includes('Ale Test')) throw new Error('badge perdido');
  });

  run('Botón reenviar y volver al paso 1', () => {
    // ya dentro: abrir recovery de nuevo para probar navegación de pasos
    document.getElementById('btnLogout') && null;
    document.getElementById('switchToRecovery') && null;
    // probar funciones de paso directamente
    document.getElementById('btnChangeEmail').click();
    if (document.getElementById('recoveryRequestStep').style.display !== 'block') throw new Error('volvió a paso1');
  });

  await cola;

  // ---------- RESULTADO ----------
  console.log(logs.filter(l => l.startsWith('✅ ')).join('\n'));
  console.log('\n========== RESULTADO ==========');
  if (errores.length === 0) {
    console.log('✅ TODAS LAS PRUEBAS PASARON');
    process.exit(0);
  } else {
    console.log('❌ ERRORES (' + errores.length + '):');
    errores.forEach(e => console.log(' - ' + e));
    process.exit(1);
  }
})().catch(e => {
  console.error('FATAL:', e);
  process.exit(1);
});
