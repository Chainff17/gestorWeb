// Cambio de contraseña verificado en el servidor; ningún hash ni clave se devuelve al navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { compare } from 'npm:bcryptjs@3.0.2';
const ORIGIN = 'https://chainff17.github.io';
const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (status: number, message: string) => new Response(JSON.stringify({ok:status===200,message}), {status,headers});
Deno.serve(async (req: Request) => {
 if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
 if (req.method!=='POST') return reply(405,'Método no admitido.');
 if (req.headers.get('origin')!==ORIGIN) return reply(403,'Origen no autorizado.');
 const auth=req.headers.get('authorization')||'';
 if (!/^Bearer [A-Za-z0-9._-]+$/.test(auth)) return reply(401,'Iniciá sesión nuevamente.');
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if (!url||!anon||!service) return reply(503,'El servicio no está configurado.');
 let body: any; try {body=await req.json();} catch {return reply(400,'Solicitud inválida.');}
 const actual=body?.actual,nueva=body?.nueva;
 if (typeof actual!=='string' || !actual || new TextEncoder().encode(actual).length>72 || typeof nueva!=='string' || nueva.length<12 || new TextEncoder().encode(nueva).length>72 || actual===nueva) return reply(400,'Revisá las contraseñas.');
 const caller=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const verifier=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try {
   const {data:{user},error}=await caller.auth.getUser(); if(error||!user||!user.email)return reply(401,'Iniciá sesión nuevamente.');
   const state=await caller.rpc('gestor_estado_cuenta_cliente'); if(state.error||state.data!=='pendiente')return reply(403,'Cuenta no disponible.');
   const check=await verifier.auth.signInWithPassword({email:user.email,password:actual});
   if(check.error||check.data.user?.id!==user.id)return reply(403,'No se pudo verificar la contraseña actual.');
   const initial=await admin.rpc('gestor_hash_inicial_cliente',{p_usuario:user.id});
   if(initial.error||typeof initial.data!=='string')return reply(503,'No se pudo verificar el estado de la cuenta.');
   if(await compare(nueva,initial.data))return reply(400,'La contraseña nueva debe ser diferente de la temporal.');
   const changed=await verifier.auth.updateUser({password:nueva});
   if(changed.error)return reply(503,'No se pudo confirmar el cambio de contraseña.');
   const current=await admin.rpc('gestor_hash_actual_cliente',{p_usuario:user.id});
   if(current.error||typeof current.data!=='string'||!await compare(nueva,current.data))return reply(503,'No se pudo verificar el cambio. Reintentá con la contraseña actual.');
   const activated=await admin.rpc('gestor_activar_cuenta_cliente',{p_usuario:user.id,p_hash_inicial:initial.data,p_hash_actual:current.data});
   if(activated.error||activated.data!==true)return reply(503,'Contraseña cambiada, pero no se pudo activar la cuenta. Reintentá con la contraseña actual.');
   return reply(200,'Contraseña cambiada y cuenta activada.');
 } catch {return reply(503,'No se pudo confirmar el cambio. Si cambió, usá la nueva como contraseña actual al reintentar.');}
});
