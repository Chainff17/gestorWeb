/* Portal de consulta: nunca solicita ni almacena el snapshot completo. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sections = ['acceso','cambiarClave','cuenta'];
  const supabase = window.supabase && window.supabase.createClient('https://kpppgkamkglfmjshpnwv.supabase.co','sb_publishable_2EQF4_-yjUoyvOeTinKmgw_HUYz1Mro', {auth:{storageKey:'gestor_cliente_auth_kpppgkamkglfmjshpnwv',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  let usuario = null, generation = 0, enCurso = false, recargarPendiente = false, datosActuales = null;
  function vista(id) { sections.forEach(s => $(s).hidden = s !== id); }
  function mensaje(texto) { $('mensaje').textContent = texto || ''; }
  function dinero(n) { const numero = Number(n); return n === null || n === undefined || n === '' || !Number.isFinite(numero) ? 'No disponible' : '$' + numero.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' CUP'; }
  function fecha(v) { if (v === null || v === undefined || v === '') return 'Fecha no disponible'; const n = Number(v); const d = new Date(typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v+'T00:00:00' : Number.isFinite(n) && v !== null && v !== '' ? n : v); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('es-ES',{day:'2-digit',month:'short',year:'numeric'}) : 'Fecha no disponible'; }
  function limpiar(conservarFiltros=false) {
    datosActuales=null;
    if (!conservarFiltros) { $('filtroDesde').value=''; $('filtroHasta').value=''; $('filtroTipo').value='todos'; }
    $('actualizado').textContent=''; $('saldo').textContent='—'; $('saludo').textContent='Hola';
    $('listaRecientes').replaceChildren(); $('listaMovimientos').replaceChildren();
    ['vistaSaldo','vistaRecientes','vistaHistorial','sinPermisos','filtrosMovimientos','vistaContacto','contactoWhatsappCliente','contactoCorreoCliente'].forEach(id=>$(id).hidden=true);
    $('contactoWhatsappCliente').removeAttribute('href'); $('contactoCorreoCliente').removeAttribute('href'); $('estadoFiltro').textContent='';
    $('claveActual').value=''; $('nuevaClave').value=''; $('confirmarClave').value='';
  }
  function renderMovimientos(list, movimientos, abiertos) {
    list.replaceChildren();
    if (!Array.isArray(movimientos) || !movimientos.length) { const p=document.createElement('p'); p.className='empty'; p.textContent=($('filtroDesde').value || $('filtroHasta').value || $('filtroTipo').value!=='todos') ? 'No hay movimientos para estos filtros.' : 'Todavía no tenés movimientos registrados.'; list.append(p); return; }
    movimientos.forEach(item => {
      if (!item || !['recibo','transferencia'].includes(item.tipo)) return;
      const row=document.createElement('article'); row.className='mov '+item.tipo;
      const resumen=document.createElement('div'); resumen.className='mov-resumen';
      const icon=document.createElement('span'); icon.className='mov-icon'; icon.setAttribute('aria-hidden','true'); icon.textContent=item.tipo==='recibo'?'↓':'↑';
      const info=document.createElement('div'); info.className='mov-detalle'; const tipo=document.createElement('strong'); tipo.textContent=item.tipo==='recibo'?'Recibo':'Transferencia'; const dia=document.createElement('small'); dia.textContent=fecha(item.fecha); info.append(tipo,dia);
      const importe=document.createElement('div'); importe.className='mov-importe'; importe.textContent=dinero(item.monto);
      if (item.tipo==='recibo' && item.neto !== null && item.neto !== undefined) { const detalle=document.createElement('small'); detalle.textContent='Neto: '+dinero(item.neto); importe.append(detalle); }
      resumen.append(icon,info,importe); row.append(resumen);
      const detalle=document.createElement('details'); detalle.className='mov-expandir';
      detalle.dataset.clave=JSON.stringify([list.id,item.tipo,item.numeroOp,item.fecha,item.monto]);
      detalle.open=abiertos.has(detalle.dataset.clave);
      const titulo=document.createElement('summary'); titulo.textContent='Ver detalles'; detalle.append(titulo);
      const datos=document.createElement('dl'); datos.className='mov-datos';
      function campo(nombre,valor) {
        if (valor===null || valor===undefined || valor==='') return;
        const dt=document.createElement('dt'),dd=document.createElement('dd'); dt.textContent=nombre; dd.textContent=String(valor); datos.append(dt,dd);
      }
      campo('Operación',item.numeroOp ? '#'+item.numeroOp : null);
      campo('Fecha',fecha(item.fecha)); campo('Importe',dinero(item.monto));
      if (item.tipo==='recibo') {
        if (item.comision!==undefined && item.comision!==null) campo('Comisión',dinero(item.comision));
        if (item.neto!==undefined && item.neto!==null) campo('Neto',dinero(item.neto));
      } else {
        campo('Destino',item.tipoDestino==='tarjeta' ? 'Tarjeta' : item.tipoDestino==='monedero' ? 'Monedero' : null);
        campo('Número de destino',item.destino);
        campo('Banco',item.banco); campo('Referencia',item.referencia);
        if (item.saldoRestante!==undefined && item.saldoRestante!==null) campo('Saldo restante registrado',dinero(item.saldoRestante));
      }
      detalle.append(datos);
      if (item.tipo==='transferencia' && item.saldoRestante!==undefined && item.saldoRestante!==null) {
        const aviso=document.createElement('p'); aviso.className='mov-nota'; aviso.textContent='Saldo calculado con los datos guardados de esta operación; puede ser distinto del saldo actual.'; detalle.append(aviso);
      }
      const pdf=document.createElement('button'); pdf.type='button'; pdf.className='mov-descargar'; pdf.textContent='Descargar comprobante PDF';
      pdf.addEventListener('click',()=>descargarPdf([item],false)); detalle.append(pdf);
      row.append(detalle); list.append(row);
    });
  }
  function fechaISO(v) {
    if (v===null || v===undefined || v==='') return null;
    const n=Number(v), d=new Date(typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v+'T00:00:00' : Number.isFinite(n) ? n : v);
    if (!Number.isFinite(d.getTime())) return null;
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function filtrosValidos() { return !$('filtroDesde').value || !$('filtroHasta').value || $('filtroDesde').value<=$('filtroHasta').value; }
  function filtrar(lista) {
    if (!filtrosValidos()) return [];
    const desde=$('filtroDesde').value,hasta=$('filtroHasta').value,tipo=$('filtroTipo').value;
    return lista.filter(item=>{
      if (!item || !['recibo','transferencia'].includes(item.tipo) || (tipo!=='todos' && item.tipo!==tipo)) return false;
      const dia=fechaISO(item.fecha);
      return !(desde || hasta) || (!!dia && (!desde || dia>=desde) && (!hasta || dia<=hasta));
    });
  }
  function renderListas(abiertos=new Set()) {
    const data=datosActuales; if (!data) return;
    const recientes=Array.isArray(data.recientes), historial=Array.isArray(data.movimientos);
    if (recientes) renderMovimientos($('listaRecientes'),filtrar(data.recientes),abiertos);
    if (historial) renderMovimientos($('listaMovimientos'),filtrar(data.movimientos),abiertos);
    const disponibles=historial ? data.movimientos : recientes ? data.recientes : [];
    $('descargarEstado').disabled=!filtrosValidos();
    $('estadoFiltro').textContent=!filtrosValidos() ? 'La fecha desde no puede ser posterior a la fecha hasta.' :
      filtrar(disponibles).length+' movimientos mostrados'+(historial ? '.' : ' entre las últimas 3 operaciones autorizadas.')+ ' Al filtrar por fecha se excluyen movimientos sin fecha.';
  }
  function renderContacto(contacto) {
    const w=contacto && typeof contacto.whatsapp==='string' && /^[1-9][0-9]{7,14}$/.test(contacto.whatsapp) ? contacto.whatsapp : null;
    const c=contacto && typeof contacto.correo==='string' && contacto.correo.length<=254 && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(contacto.correo) ? contacto.correo : null;
    $('contactoWhatsappCliente').hidden=!w; $('contactoCorreoCliente').hidden=!c; $('vistaContacto').hidden=!w&&!c;
    if (w) $('contactoWhatsappCliente').href='https://wa.me/'+w; else $('contactoWhatsappCliente').removeAttribute('href');
    if (c) $('contactoCorreoCliente').href='mailto:'+c; else $('contactoCorreoCliente').removeAttribute('href');
  }
  function render(data) {
    const abiertos=new Set([...document.querySelectorAll('.mov-expandir[open]')].map(el=>el.dataset.clave));
    limpiar(true); datosActuales=data;
    $('saludo').textContent = data.nombre ? 'Hola, ' + data.nombre : 'Hola';
    const sincronizado=data.sincronizadoEn ? new Date(data.sincronizadoEn) : null;
    $('actualizado').textContent = (sincronizado && Number.isFinite(sincronizado.getTime()) ? 'Datos sincronizados: '+sincronizado.toLocaleString('es-ES')+' · ' : '') + 'Consulta actualizada: ' + new Date().toLocaleString('es-ES');
    const tiene = k => Object.prototype.hasOwnProperty.call(data,k);
    const saldo=tiene('saldo'), recientes=Array.isArray(data.recientes), historial=Array.isArray(data.movimientos);
    $('vistaSaldo').hidden=!saldo; $('vistaRecientes').hidden=!recientes; $('vistaHistorial').hidden=!historial;
    $('filtrosMovimientos').hidden=!recientes&&!historial;
    $('sinPermisos').hidden=saldo || recientes || historial;
    if (saldo) $('saldo').textContent=dinero(data.saldo);
    renderListas(abiertos);
  }
  function descargarPdf(movimientos,estado) {
    if (!datosActuales || !usuario || (estado && !filtrosValidos())) return;
    try {
      const PDF=window.jspdf && window.jspdf.jsPDF; if (!PDF) throw new Error('PDF no disponible');
      const doc=new PDF(), ancho=doc.internal.pageSize.getWidth(), alto=doc.internal.pageSize.getHeight(); let y=18;
      function linea(texto,tamano=10) {
        doc.setFontSize(tamano);
        const lineas=doc.splitTextToSize(String(texto).replace(/•/g,'*'),ancho-30);
        for (const parte of lineas) { if (y>alto-18) {doc.addPage(); y=18;} doc.text(parte,15,y); y+=tamano>=14 ? 8 : 6; }
      }
      linea(estado ? 'Estado de cuenta - Gestor' : 'Comprobante de operación - Gestor',15);
      linea('Documento informativo de Gestor. No es un comprobante bancario y no confirma acreditaciones.');
      linea('Cliente: '+String(datosActuales.nombre || 'Cliente'));
      linea('Generado: '+new Date().toLocaleString('es-ES'));
      if (estado) {
        linea('Período: '+($('filtroDesde').value || 'sin inicio')+' a '+($('filtroHasta').value || 'sin fin')+' | Tipo: '+$('filtroTipo').value);
        if (Object.prototype.hasOwnProperty.call(datosActuales,'saldo')) linea('Saldo actual en Gestor: '+dinero(datosActuales.saldo));
        if (!Array.isArray(datosActuales.movimientos)) linea('Solo se incluyen las últimas 3 operaciones autorizadas.');
      }
      linea('Movimientos: '+movimientos.length); y+=3;
      for (const item of movimientos) {
        linea((item.tipo==='recibo'?'Recibo':'Transferencia')+(item.numeroOp ? ' #'+item.numeroOp : '')+' | '+fecha(item.fecha),12);
        linea('Importe: '+dinero(item.monto));
        if (item.tipo==='recibo') {
          if (item.comision!==undefined && item.comision!==null) linea('Comisión: '+dinero(item.comision));
          if (item.neto!==undefined && item.neto!==null) linea('Neto: '+dinero(item.neto));
        } else {
          if (item.tipoDestino) linea('Tipo de destino: '+(item.tipoDestino==='tarjeta'?'Tarjeta':'Monedero'));
          if (item.destino) linea('Destino: '+item.destino);
          if (item.banco) linea('Banco: '+item.banco);
          if (item.referencia) linea('Referencia: '+item.referencia);
          if (item.saldoRestante!==undefined && item.saldoRestante!==null) linea('Saldo restante registrado: '+dinero(item.saldoRestante)+' (puede diferir del saldo actual)');
        }
        y+=5;
      }
      doc.save(estado?'estado-cuenta-gestor.pdf':'comprobante-gestor.pdf'); mensaje('PDF generado en este dispositivo.');
    } catch (_) { mensaje('No se pudo generar el PDF. Revisá tu conexión e intentá nuevamente.'); }
  }
  async function cargar() {
    if (!supabase || !usuario) return; if (enCurso) { recargarPendiente=true; return; } const token=++generation, userId=usuario.id; enCurso=true; $('reintentar').hidden=true; mensaje('Consultando tu cuenta…');
    try {
      let {data:estado,error}=await supabase.rpc('gestor_estado_cuenta_cliente');
      if (error) throw error; if (token!==generation || !usuario || usuario.id!==userId) return;
      if (estado==='pendiente') { limpiar(); vista('cambiarClave'); mensaje(''); return; }
      if (estado!=='activo') { limpiar(); vista(null); mensaje('Tu cuenta de consulta no está disponible. Contactá a quien administra tu cuenta.'); return; }
      const resultado=await supabase.rpc('gestor_portal_cliente'); if (resultado.error) throw resultado.error;
      if (token!==generation || !usuario || usuario.id!==userId) return;
      if (!resultado.data || typeof resultado.data!=='object') throw new Error('Respuesta inválida');
      render(resultado.data); vista('cuenta'); mensaje('');
      try {
        const contacto=await supabase.rpc('gestor_contacto_para_cliente');
        if (token===generation && usuario && usuario.id===userId && !contacto.error) renderContacto(contacto.data);
      } catch (_) { /* sin contacto configurado o sin conexión */ }
    } catch (_) { if (token===generation) { limpiar(); vista(null); $('reintentar').hidden=false; mensaje('No se pudo consultar tu cuenta. Revisá tu conexión y volvé a intentar.'); } }
    finally { enCurso=false; if (recargarPendiente) { recargarPendiente=false; if (usuario) setTimeout(cargar,0); } }
  }
  async function iniciar() {
    if (!supabase) { vista('acceso'); mensaje('No se pudo cargar el servicio. Revisá tu conexión.'); return; }
    const {data,error}=await supabase.auth.getSession(); if (error) { vista('acceso'); mensaje('No se pudo iniciar la sesión.'); return; }
    usuario=data.session && data.session.user || null; $('salir').hidden=!usuario;
    if (usuario) await cargar(); else { limpiar(); vista('acceso'); mensaje(''); }
    supabase.auth.onAuthStateChange((_event,session)=>{ const next=session && session.user || null; if ((usuario && usuario.id) === (next && next.id)) return; generation++; usuario=next; $('salir').hidden=!usuario; if (usuario) setTimeout(cargar,0); else { limpiar(); vista('acceso'); mensaje(''); } });
  }
  $('formAcceso').addEventListener('submit',async e=>{ e.preventDefault(); if (!supabase) { mensaje('No se pudo cargar el servicio.'); return; } const btn=e.currentTarget.querySelector('button'); btn.disabled=true; mensaje('Ingresando…'); try { const {data,error}=await supabase.auth.signInWithPassword({email:$('correo').value.trim(),password:$('clave').value}); $('clave').value=''; if (error || !data.session) { mensaje('No se pudo entrar. Revisá el correo y la contraseña.'); return; } usuario=data.session.user; $('salir').hidden=false; await cargar(); } catch { $('clave').value=''; mensaje('No se pudo entrar. Revisá tu conexión.'); } finally {btn.disabled=false;} });
  $('formClave').addEventListener('submit',async e=>{ e.preventDefault(); const btn=e.currentTarget.querySelector('button'), actual=$('claveActual').value, clave=$('nuevaClave').value; if (!actual || clave.length<12 || new TextEncoder().encode(clave).length>72 || new TextEncoder().encode(actual).length>72 || clave!==$('confirmarClave').value || clave===actual) { mensaje('La contraseña nueva debe ser diferente, coincidir en ambos campos, tener al menos 12 caracteres y no superar 72 bytes UTF-8.'); return; } btn.disabled=true; mensaje('Actualizando contraseña…'); try { const {data,error}=await supabase.functions.invoke('activar-cuenta-cliente',{body:{actual,nueva:clave}}); $('claveActual').value=''; $('nuevaClave').value=''; $('confirmarClave').value=''; if (error || !data || data.ok!==true) throw error || new Error('No se confirmó'); await cargar(); } catch { $('claveActual').value=''; $('nuevaClave').value=''; $('confirmarClave').value=''; mensaje('No se pudo confirmar el cambio. Comprobá la contraseña actual y la conexión; si cambió, usá la nueva como contraseña actual al reintentar.'); } finally {btn.disabled=false;} });
  ['filtroDesde','filtroHasta','filtroTipo'].forEach(id=>$(id).addEventListener('change',()=>renderListas()));
  $('limpiarFiltros').addEventListener('click',()=>{ $('filtroDesde').value=''; $('filtroHasta').value=''; $('filtroTipo').value='todos'; renderListas(); });
  $('descargarEstado').addEventListener('click',()=>{if (!datosActuales) return; const lista=Array.isArray(datosActuales.movimientos)?datosActuales.movimientos:datosActuales.recientes; if (Array.isArray(lista)) descargarPdf(filtrar(lista),true);});
  $('actualizar').addEventListener('click',cargar);
  $('reintentar').addEventListener('click',cargar);
  $('salir').addEventListener('click',async()=>{ generation++; usuario=null; limpiar(); vista('acceso'); $('salir').hidden=true; $('reintentar').hidden=true; mensaje(''); try { await supabase.auth.signOut(); } catch { mensaje('No se pudo cerrar la sesión en el servidor.'); } });
  window.addEventListener('online',()=>{if(usuario)cargar();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible' && usuario)cargar();});
  setInterval(()=>{if(usuario && document.visibilityState==='visible') cargar();},30000);
  iniciar();
})();
