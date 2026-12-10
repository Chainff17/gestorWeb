// Ejecutar solo en Supabase Edge Functions. La clave de servicio nunca se envía al navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const ORIGIN = 'https://chainff17.github.io';
const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (status: number, message: string) => new Response(JSON.stringify({ ok: status === 200, message }), {status, headers});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, 'Método no admitido.');
  // No exponer la operación a páginas de otros orígenes. La autorización también se verifica en el servidor y en la base de datos.
  if (req.headers.get('origin') !== ORIGIN) return reply(403, 'Origen no autorizado.');
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer [A-Za-z0-9._-]+$/.test(auth)) return reply(401, 'Iniciá sesión nuevamente.');
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return reply(503, 'El servicio no está configurado.');
  let input: any;
  try { input = await req.json(); } catch { return reply(400, 'Solicitud inválida.'); }
  const clienteId = input?.clienteId, revision = input?.revision, email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '', password = input?.password;
  if (typeof clienteId !== 'string' || clienteId.length < 1 || clienteId.length > 120 || !Number.isSafeInteger(revision) || revision < 0 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72) return reply(400, 'Revisá el correo y la contraseña temporal (mínimo 12 caracteres y máximo 72 bytes UTF-8).');
  const caller = createClient(url, anon, {global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const admin = createClient(url, service, {auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError} = await caller.auth.getUser();
  if (authError || !user) return reply(401, 'Iniciá sesión nuevamente.');
  let reserva: string | null = null;
  let creada = false;
  try {
    const result = await caller.rpc('gestor_reservar_acceso_cliente',{p_cliente_id:clienteId,p_revision:revision});
    if (result.error || typeof result.data !== 'string') return reply(409, 'No se pudo reservar la ficha: revisá que esté sincronizada, activa y sin otro acceso.');
    reserva = result.data;
    const created = await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{gestor_cliente:true}});
    if (created.error || !created.data.user) {
      await admin.rpc('gestor_cancelar_reserva_cliente',{p_id:reserva,p_propietario:user.id});
      return reply(409, 'No se pudo crear la cuenta. Comprobá el correo y si ya tiene una cuenta; no se vinculan cuentas existentes automáticamente.');
    }
    creada = true;
    const completed = await admin.rpc('gestor_completar_acceso_cliente',{p_id:reserva,p_propietario:user.id,p_usuario:created.data.user.id});
    if (completed.error) return reply(500, 'La cuenta quedó sin vincular. No entregues la contraseña; solicitá asistencia antes de reintentar.');
    return reply(200, 'Cuenta creada. Entregá la contraseña temporal de forma privada; deberá cambiarla antes de consultar.');
  } catch {
    if (reserva && !creada) { try { await admin.rpc('gestor_cancelar_reserva_cliente',{p_id:reserva,p_propietario:user.id}); } catch { /* reserva vence */ } }
    return reply(503, creada ? 'La cuenta pudo quedar sin vincular. No entregues la contraseña; solicitá asistencia.' : 'No se pudo completar la solicitud. Comprobá antes de reintentar.');
  }
});
