/* Pruebas sintéticas aisladas en PGlite. No se conectan a producción. */
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY, encrypted_password text, raw_app_meta_data jsonb DEFAULT '{}'::jsonb);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE public.gestor_snapshots(user_id uuid PRIMARY KEY,payload jsonb,revision bigint DEFAULT 0,updated_at timestamptz DEFAULT now());
      ALTER TABLE public.gestor_snapshots ENABLE ROW LEVEL SECURITY;
      GRANT SELECT ON public.gestor_snapshots TO authenticated;
      CREATE POLICY propio ON public.gestor_snapshots FOR SELECT TO authenticated USING (auth.uid()=user_id);
      CREATE TABLE public.gestor_sms_bpa(id uuid DEFAULT gen_random_uuid(),user_id uuid);
      CREATE TABLE public.gestor_preferencias(user_id uuid PRIMARY KEY,preferencias jsonb);
      GRANT INSERT, UPDATE ON public.gestor_preferencias TO authenticated;
      CREATE FUNCTION public.guardar_gestor_snapshot(p jsonb,r bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN INSERT INTO public.gestor_snapshots(user_id,payload) VALUES(auth.uid(),p) ON CONFLICT(user_id) DO UPDATE SET payload=EXCLUDED.payload; END $$;
      GRANT USAGE ON SCHEMA public TO anon; GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
    `);
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/migrations/202612100009_portal_clientes.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/migrations/202612100010_detalles_portal_cliente.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/migrations/202612110011_contacto_portal_cliente.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/migrations/202612110012_vista_previa_portal.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/migrations/202612110013_contacto_publico_portal.sql'),'utf8'));
    await db.exec(`
      INSERT INTO auth.users(id,encrypted_password,raw_app_meta_data) VALUES
       ('00000000-0000-0000-0000-000000000001','owner','{}'),
       ('00000000-0000-0000-0000-000000000002','initial','{"gestor_cliente":true}'),
       ('00000000-0000-0000-0000-000000000003','other','{}');
      INSERT INTO public.gestor_administradores_portal(usuario_id) VALUES ('00000000-0000-0000-0000-000000000001');
      SET ROLE anon;
      DO $$ BEGIN
        IF public.gestor_contacto_publico_portal() IS DISTINCT FROM '{"whatsapp":null,"correo":null}'::jsonb THEN RAISE EXCEPTION 'unconfigured contact not empty'; END IF;
        BEGIN PERFORM * FROM public.gestor_contactos_portal; RAISE EXCEPTION 'anonymous table read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END $$;
      RESET ROLE;
      INSERT INTO public.gestor_snapshots(user_id,payload) VALUES ('00000000-0000-0000-0000-000000000001',
       '{"clientes":[{"id":"a","nombre":"Ana","saldo":100,"nota":"SECRETO","grupoWhatsapp":"https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV"},{"id":"b","nombre":"Beto","saldo":200}],"recibos":[{"clienteId":"a","monto":80,"comision":5,"neto":75,"fecha":1700000000000,"numeroOp":21,"nota":"PRIVADA"},{"clienteId":"a","monto":11,"fecha":1700000000002},{"clienteId":"a","monto":12,"fecha":1700000000003},{"clienteId":"b","monto":50}],"transferencias":[{"clienteId":"a","monto":25,"saldoAntes":100,"fecha":1700000000001,"numeroOp":22,"tipoDestino":"tarjeta","numeroDestino":"1111222233338899","banco":"BPA","referenciaBpa":"TEST-REF","nota":"SECRETO"},{"clienteId":"b","monto":99}],"finanzas":[{"monto":1234}]}');
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        IF public.gestor_leer_contacto_portal()->>'revision' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'wrong initial contact'; END IF;
        IF public.gestor_guardar_contacto_portal('5351234567','prueba@example.invalid',0)->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'contact save failed'; END IF;
        IF public.gestor_guardar_contacto_portal('5350000000',NULL,0)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'stale contact saved'; END IF;
        BEGIN PERFORM public.gestor_guardar_contacto_portal('invalido',NULL,1); RAISE EXCEPTION 'invalid contact saved'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
        IF NOT public.gestor_puede_administrar_portal() THEN RAISE EXCEPTION 'approved owner denied'; END IF;
        IF public.gestor_estado_cuenta_cliente()<>'no_cliente' THEN RAISE EXCEPTION 'owner classified as client'; END IF;
        BEGIN PERFORM public.gestor_reservar_acceso_cliente('inexistente',0); RAISE EXCEPTION 'invalid client accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
        BEGIN PERFORM public.gestor_reservar_acceso_cliente('a',1); RAISE EXCEPTION 'stale revision accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
      END $$;
      RESET ROLE;
      SET ROLE anon;
      DO $$ DECLARE r jsonb:=public.gestor_contacto_publico_portal(); BEGIN
        IF r IS DISTINCT FROM '{"whatsapp":"5351234567","correo":"prueba@example.invalid"}'::jsonb THEN RAISE EXCEPTION 'unexpected public contact'; END IF;
      END $$;
      RESET ROLE;
      INSERT INTO public.gestor_administradores_portal(usuario_id) VALUES ('00000000-0000-0000-0000-000000000003');
      SET ROLE anon;
      DO $$ BEGIN IF public.gestor_contacto_publico_portal() IS DISTINCT FROM '{"whatsapp":null,"correo":null}'::jsonb THEN RAISE EXCEPTION 'ambiguous contact shown'; END IF; END $$;
      RESET ROLE;
      DELETE FROM public.gestor_administradores_portal WHERE usuario_id='00000000-0000-0000-0000-000000000003';
      CREATE TEMP TABLE test_reserva AS SELECT public.gestor_reservar_acceso_cliente('a',0) AS id;
      SELECT public.gestor_completar_acceso_cliente((SELECT id FROM test_reserva),'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        BEGIN PERFORM public.gestor_vista_previa_cliente('a'); RAISE EXCEPTION 'client can preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_proyeccion_portal_interna(gen_random_uuid()); RAISE EXCEPTION 'client can call internal projection'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_contacto_para_cliente(); RAISE EXCEPTION 'pending user got contact'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_leer_contacto_portal(); RAISE EXCEPTION 'client can read manager settings'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_guardar_contacto_portal('5350000000',NULL,0); RAISE EXCEPTION 'client can change contact'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_permisos_cliente('a',true,true,true,0); RAISE EXCEPTION 'client can change permissions'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        IF public.gestor_estado_cuenta_cliente()<>'pendiente' THEN RAISE EXCEPTION 'wrong pending state'; END IF;
        BEGIN PERFORM public.gestor_activar_cuenta_cliente(auth.uid(),'initial','changed'); RAISE EXCEPTION 'client can activate directly'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_hash_actual_cliente(auth.uid()); RAISE EXCEPTION 'client can read current hash'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN INSERT INTO public.gestor_preferencias VALUES(auth.uid(),'{}'); RAISE EXCEPTION 'client can write preferences'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_hash_inicial_cliente(auth.uid()); RAISE EXCEPTION 'client can read hash'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_portal_cliente(); RAISE EXCEPTION 'unactivated portal accessible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.guardar_gestor_snapshot('{}',NULL); RAISE EXCEPTION 'client can write snapshot'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_reservar_acceso_cliente('a',0); RAISE EXCEPTION 'client can invite'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM * FROM public.gestor_accesos_cliente; RAISE EXCEPTION 'client can read access table'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_completar_acceso_cliente(gen_random_uuid(),auth.uid(),auth.uid()); RAISE EXCEPTION 'client can complete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        IF (SELECT count(*) FROM public.gestor_snapshots)<>0 THEN RAISE EXCEPTION 'RLS leaked snapshot'; END IF;
      END $$;
      RESET ROLE;
      SET ROLE service_role;
      DO $$ BEGIN IF public.gestor_activar_cuenta_cliente('00000000-0000-0000-0000-000000000002','initial','changed') THEN RAISE EXCEPTION 'unchanged password activated'; END IF; END $$;
      RESET ROLE;
      UPDATE auth.users SET encrypted_password='changed' WHERE id='00000000-0000-0000-0000-000000000002';
      SET ROLE service_role;
      DO $$ BEGIN
        IF public.gestor_activar_cuenta_cliente('00000000-0000-0000-0000-000000000002','wrong','changed') THEN RAISE EXCEPTION 'wrong initial hash accepted'; END IF;
        IF public.gestor_activar_cuenta_cliente('00000000-0000-0000-0000-000000000002','initial','stale') THEN RAISE EXCEPTION 'stale current hash accepted'; END IF;
        IF NOT public.gestor_activar_cuenta_cliente('00000000-0000-0000-0000-000000000002','initial','changed') THEN RAISE EXCEPTION 'activation failed'; END IF;
      END $$;
      RESET ROLE; SET ROLE authenticated;
      DO $$ DECLARE r jsonb; BEGIN
        r:=public.gestor_portal_cliente();
        IF r::text LIKE '%ABCDEFGHIJKLMNOPQRSTUV%' OR r ? 'grupoWhatsapp' THEN RAISE EXCEPTION 'group invite leaked in portal'; END IF;
        IF public.gestor_contacto_para_cliente()->>'whatsapp' IS DISTINCT FROM '5351234567' OR public.gestor_contacto_para_cliente()->>'correo' IS DISTINCT FROM 'prueba@example.invalid' THEN RAISE EXCEPTION 'client contact missing'; END IF;
        IF r->>'nombre' IS DISTINCT FROM 'Ana' OR r->>'sincronizadoEn' IS NULL OR r ? 'saldo' OR r ? 'recientes' OR r ? 'movimientos' THEN RAISE EXCEPTION 'default must deny access %',r; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        BEGIN PERFORM public.gestor_permisos_cliente('a',true,true,true,0); RAISE EXCEPTION 'other user can grant permissions'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        BEGIN PERFORM public.gestor_permisos_cliente('a',NULL,true,true,0); RAISE EXCEPTION 'null permission accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
        IF public.gestor_vista_previa_cliente('a')->'proyeccion' ? 'saldo' THEN RAISE EXCEPTION 'preview leaked default balance'; END IF;
        IF NOT public.gestor_permisos_cliente('a',true,false,false,0) THEN RAISE EXCEPTION 'permission change failed'; END IF;
        IF public.gestor_vista_previa_cliente('a')->'proyeccion'->>'saldo' IS DISTINCT FROM '100' THEN RAISE EXCEPTION 'preview balance missing'; END IF;
        IF public.gestor_permisos_cliente('a',true,true,true,0) THEN RAISE EXCEPTION 'stale permissions accepted'; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false); SET ROLE authenticated;
      DO $$ DECLARE r jsonb:=public.gestor_portal_cliente(); BEGIN
        IF r::text LIKE '%ABCDEFGHIJKLMNOPQRSTUV%' OR r ? 'grupoWhatsapp' THEN RAISE EXCEPTION 'group invite leaked in full portal'; END IF;
        IF (r->>'saldo')::numeric IS DISTINCT FROM 100 OR r ? 'recientes' OR r ? 'movimientos' THEN RAISE EXCEPTION 'balance-only leaked or failed %',r; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
      SELECT public.gestor_permisos_cliente('a',false,true,false,1);
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false); SET ROLE authenticated;
      DO $$ DECLARE r jsonb:=public.gestor_portal_cliente(); BEGIN
        IF r ? 'saldo' OR r ? 'movimientos' OR jsonb_array_length(r->'recientes') IS DISTINCT FROM 3 OR (r->'recientes'->0->>'monto')::numeric IS DISTINCT FROM 12 THEN RAISE EXCEPTION 'recent-only leaked or failed %',r; END IF;
        IF r::text ~ 'SECRETO|PRIVADA|Beto|1234|1111222233338899|numeroDestino|nota|saldoRestante' THEN RAISE EXCEPTION 'private fields leaked %',r; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
      SELECT public.gestor_permisos_cliente('a',false,false,true,2);
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false); SET ROLE authenticated;
      DO $$ DECLARE r jsonb:=public.gestor_portal_cliente(); BEGIN
        IF r ? 'saldo' OR r ? 'recientes' OR jsonb_array_length(r->'movimientos') IS DISTINCT FROM 4 THEN RAISE EXCEPTION 'history-only leaked or failed %',r; END IF;
        IF r->'movimientos'->2->>'destino' IS DISTINCT FROM '•••• 8899' OR r->'movimientos'->2->>'referencia' IS DISTINCT FROM 'TEST-REF' OR r->'movimientos'->3->>'comision' IS DISTINCT FROM '5' THEN RAISE EXCEPTION 'missing operation details %',r; END IF;
        IF r::text ~ 'SECRETO|PRIVADA|Beto|1234|1111222233338899|numeroDestino|nota|saldoRestante' THEN RAISE EXCEPTION 'private fields leaked %',r; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
      SELECT public.gestor_permisos_cliente('a',true,true,true,3);
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false); SET ROLE authenticated;
      DO $$ DECLARE r jsonb:=public.gestor_portal_cliente(); BEGIN
        IF (r->>'saldo')::numeric IS DISTINCT FROM 100 OR jsonb_array_length(r->'recientes') IS DISTINCT FROM 3 OR jsonb_array_length(r->'movimientos') IS DISTINCT FROM 4 THEN RAISE EXCEPTION 'full access failed %',r; END IF;
        IF (r->'movimientos'->2->>'saldoRestante')::numeric IS DISTINCT FROM 75 THEN RAISE EXCEPTION 'balance permission did not expose historical balance %',r; END IF;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
      DO $$ DECLARE i integer; r jsonb; BEGIN
        BEGIN
          FOR i IN 0..7 LOOP
            PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
            IF NOT public.gestor_permisos_cliente('a',(i&1)>0,(i&2)>0,(i&4)>0,4+i) THEN RAISE EXCEPTION 'permission setup'; END IF;
            r:=public.gestor_vista_previa_cliente('a')->'proyeccion';
            PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
            IF r IS DISTINCT FROM public.gestor_portal_cliente() THEN RAISE EXCEPTION 'preview differs for permission %',i; END IF;
          END LOOP;
          RAISE EXCEPTION 'rollback fixture' USING ERRCODE='P0999';
        EXCEPTION WHEN SQLSTATE 'P0999' THEN NULL; END;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      UPDATE public.gestor_snapshots SET payload=jsonb_set(payload,'{clientes,0,saldo}','125') WHERE user_id='00000000-0000-0000-0000-000000000001';
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
      SET ROLE authenticated;
      DO $$ BEGIN IF (public.gestor_portal_cliente()->>'saldo')::numeric IS DISTINCT FROM 125 THEN RAISE EXCEPTION 'updated balance not visible'; END IF; END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      UPDATE public.gestor_snapshots SET payload=jsonb_set(payload,'{clientes}',(payload->'clientes') || '[{"id":"a","nombre":"Duplicada"}]'::jsonb) WHERE user_id='00000000-0000-0000-0000-000000000001';
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false); SET ROLE authenticated;
      DO $$ BEGIN BEGIN PERFORM public.gestor_portal_cliente(); RAISE EXCEPTION 'duplicate client id leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $$;
      RESET ROLE; SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      UPDATE public.gestor_snapshots SET payload=jsonb_set(payload,'{clientes}',(payload->'clientes') - 2) WHERE user_id='00000000-0000-0000-0000-000000000001';
      UPDATE public.gestor_snapshots SET payload=jsonb_set(payload,'{clientes,0,archivado}','true') WHERE user_id='00000000-0000-0000-0000-000000000001';
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
      SET ROLE authenticated;
      DO $$ BEGIN BEGIN PERFORM public.gestor_portal_cliente(); RAISE EXCEPTION 'archived client could view data'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      UPDATE public.gestor_snapshots SET payload=jsonb_set(payload,'{clientes,0,archivado}','false') WHERE user_id='00000000-0000-0000-0000-000000000001';
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        BEGIN PERFORM public.gestor_vista_previa_cliente('a'); RAISE EXCEPTION 'other owner previewed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        IF public.gestor_puede_administrar_portal() THEN RAISE EXCEPTION 'unapproved account authorized'; END IF;
        IF public.gestor_revocar_acceso_cliente('a') THEN RAISE EXCEPTION 'other owner revoked access'; END IF;
        BEGIN PERFORM public.gestor_reservar_acceso_cliente('a',0); RAISE EXCEPTION 'unapproved account can create clients'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.gestor_portal_cliente(); RAISE EXCEPTION 'other user accessed portal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      SET ROLE authenticated;
      DO $$ BEGIN IF NOT public.gestor_revocar_acceso_cliente('a') THEN RAISE EXCEPTION 'revoke failed'; END IF; BEGIN PERFORM public.gestor_vista_previa_cliente('a'); RAISE EXCEPTION 'revoked preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; IF public.gestor_permisos_cliente('a',true,true,true,4) THEN RAISE EXCEPTION 'revoked account changed'; END IF; END $$;
      RESET ROLE;
      SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
      SET ROLE authenticated;
      DO $$ BEGIN
        BEGIN PERFORM public.gestor_contacto_para_cliente(); RAISE EXCEPTION 'revoked client got contact'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        IF public.gestor_estado_cuenta_cliente()<>'revocado' THEN RAISE EXCEPTION 'wrong revoked state'; END IF;
        BEGIN PERFORM public.gestor_portal_cliente(); RAISE EXCEPTION 'revocation bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN PERFORM public.guardar_gestor_snapshot('{}',NULL); RAISE EXCEPTION 'revoked client can write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END $$;
    `);
    console.log('OK: aislamiento, proyección mínima, activación, revocación y bloqueo de escritura');
  } finally { await db.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
