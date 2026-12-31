// PostgreSQL aislado: no conecta con ninguna cuenta real.
const fs=require('node:fs'),assert=require('node:assert/strict'),{PGlite}=require('@electric-sql/pglite');
(async()=>{const db=new PGlite();try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION public.gestor_es_cuenta_cliente(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='00000000-0000-0000-0000-000000000003'::uuid $$;
 CREATE FUNCTION public.guardar_gestor_snapshot(jsonb,bigint) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"ok":true}'::jsonb $$;
 GRANT USAGE ON SCHEMA auth,public TO authenticated;`);
 for(const file of ['202612030004_sms_bpa.sql','202612040005_sms_bpa_monedero.sql','202612050006_sms_bpa_original.sql','202612110014_tarjetas_propias.sql','202612110015_asignar_tarjeta_destino_distinto.sql']) await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
 await db.exec(`INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
 SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
 DO $$ DECLARE r jsonb; t uuid; e uuid; s uuid; BEGIN
 r:=public.gestor_crear_tarjeta_propia('Mi tarjeta','1111'); t:=(r->>'id')::uuid;
 IF r->>'ok'<>'true' OR (public.gestor_listar_tarjetas_propias()->0->>'saldo')::numeric<>0 THEN RAISE EXCEPTION 'saldo inicial'; END IF;
 IF public.gestor_crear_tarjeta_propia('Otra','1111')->>'error'<>'ultimos_existentes' THEN RAISE EXCEPTION 'duplicado tarjeta'; END IF;
 r:=public.gestor_recibir_sms_bpa_v2('T1','2025-12-02',50.25,'2222','tarjeta','sms',NULL,NULL); SELECT id INTO s FROM public.gestor_sms_bpa WHERE referencia='T1';
 IF public.gestor_asignar_sms_tarjeta_propia(s,t,0)->>'error'<>'destino_no_coincide' OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'pendiente' THEN RAISE EXCEPTION 'destino distinto'; END IF;
 r:=public.gestor_recibir_sms_bpa_v2('T2','2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL); SELECT id INTO s FROM public.gestor_sms_bpa WHERE referencia='T2';
 r:=public.gestor_asignar_sms_tarjeta_propia(s,t,0); e:=(r->>'id')::uuid;
 IF r->>'ok'<>'true' OR (public.gestor_listar_tarjetas_propias()->0->>'saldo')::numeric<>50.25 OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'registrado' THEN RAISE EXCEPTION 'asignación'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia(s,t,0)->>'error'<>'ya_registrado' THEN RAISE EXCEPTION 'duplicado'; END IF;
 r:=public.gestor_recibir_sms_bpa_v2('T3','2025-12-02',10,'1111','tarjeta','sms',NULL,NULL);
 IF public.gestor_asignar_sms_tarjeta_propia((SELECT id FROM public.gestor_sms_bpa WHERE referencia='T3'),t,0)->>'error'<>'saldo_cambio' OR (SELECT estado FROM public.gestor_sms_bpa WHERE referencia='T3')<>'pendiente' THEN RAISE EXCEPTION 'saldo obsoleto'; END IF;
 r:=public.gestor_registrar_sms_bpa(s,1,'{"transferencias":[]}'::jsonb,'op'); IF r->>'error'<>'ya_registrado' THEN RAISE EXCEPTION 'asignación doble entre clientes y tarjeta'; END IF;
 PERFORM set_config('test.tarjeta',t::text,false); PERFORM set_config('test.entrada',e::text,false); PERFORM set_config('test.sms',s::text,false);
 IF public.gestor_asignar_sms_tarjeta_propia((SELECT id FROM public.gestor_sms_bpa WHERE referencia='T1'),t,0)->>'error'<>'destino_no_coincide' THEN RAISE EXCEPTION 'destino'; END IF;
 r:=public.gestor_revertir_entrada_tarjeta_propia(e); IF r->>'ok'<>'true' OR (public.gestor_listar_tarjetas_propias()->0->>'saldo')::numeric<>0 OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'pendiente' THEN RAISE EXCEPTION 'reversión'; END IF;
 IF public.gestor_revertir_entrada_tarjeta_propia(e)->>'error'<>'ya_procesado' THEN RAISE EXCEPTION 'doble reversión'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia(s,t,0)->>'ok'<>'true' THEN RAISE EXCEPTION 'reasignación'; END IF;
 -- La API v2 permite elegir un destino distinto solo con confirmación explícita.
 SELECT id INTO s FROM public.gestor_sms_bpa WHERE referencia='T1';
 IF public.gestor_asignar_sms_tarjeta_propia_v2(s,t,50.25,false)->>'error'<>'confirmacion_destino' OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'pendiente' THEN RAISE EXCEPTION 'destino no confirmado'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia_v2(s,t,50.25,NULL)->>'error'<>'confirmacion_destino' THEN RAISE EXCEPTION 'confirmación nula'; END IF;
 r:=public.gestor_asignar_sms_tarjeta_propia_v2(s,t,50.25,true); e:=(r->>'id')::uuid;
 IF r->>'ok'<>'true' OR (public.gestor_listar_tarjetas_propias()->0->>'saldo')::numeric<>100.50 OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'registrado' THEN RAISE EXCEPTION 'destino distinto confirmado'; END IF;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.gestor_listar_tarjetas_propias()->0->'entradas') x WHERE x->>'id'=e::text AND x->>'destino_distinto'='true') THEN RAISE EXCEPTION 'auditoría de destino distinto'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia_v2(s,t,100.50,true)->>'error'<>'ya_registrado' THEN RAISE EXCEPTION 'duplicado v2'; END IF;
 r:=public.gestor_revertir_entrada_tarjeta_propia(e); IF r->>'ok'<>'true' OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=s)<>'pendiente' THEN RAISE EXCEPTION 'reversión destino distinto'; END IF;
 r:=public.gestor_recibir_sms_bpa_v2('W1','2025-12-02',11,'3333','monedero','usuario','5350003333','MON1'); SELECT id INTO s FROM public.gestor_sms_bpa WHERE referencia='W1';
 IF public.gestor_asignar_sms_tarjeta_propia_v2(s,t,50.25,false)->>'error'<>'confirmacion_destino' THEN RAISE EXCEPTION 'monedero sin confirmación'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia_v2(s,t,0,true)->>'error'<>'saldo_cambio' THEN RAISE EXCEPTION 'saldo obsoleto v2'; END IF;
 r:=public.gestor_asignar_sms_tarjeta_propia_v2(s,t,50.25,true); IF r->>'ok'<>'true' OR (public.gestor_listar_tarjetas_propias()->0->>'saldo')::numeric<>61.25 THEN RAISE EXCEPTION 'monedero confirmado'; END IF;

 END $$;
 SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
 DO $$ BEGIN IF jsonb_array_length(public.gestor_listar_tarjetas_propias())<>0 THEN RAISE EXCEPTION 'aislamiento'; END IF;
 IF public.gestor_revertir_entrada_tarjeta_propia(current_setting('test.entrada')::uuid)->>'error'<>'no_disponible' THEN RAISE EXCEPTION 'reversión cruzada'; END IF;
 IF public.gestor_asignar_sms_tarjeta_propia(current_setting('test.sms')::uuid,current_setting('test.tarjeta')::uuid,0)->>'error'<>'no_disponible' OR public.gestor_asignar_sms_tarjeta_propia_v2(current_setting('test.sms')::uuid,current_setting('test.tarjeta')::uuid,0,true)->>'error'<>'no_disponible' THEN RAISE EXCEPTION 'asignación cruzada'; END IF;
 BEGIN PERFORM * FROM public.gestor_tarjetas_propias; RAISE EXCEPTION 'lectura directa'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END $$;
 SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
 DO $$ BEGIN PERFORM public.gestor_crear_tarjeta_propia('prohibida','1234'); RAISE EXCEPTION 'cliente puede escribir'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
 DO $$ BEGIN PERFORM public.gestor_asignar_sms_tarjeta_propia_v2(current_setting('test.sms')::uuid,current_setting('test.tarjeta')::uuid,0,true); RAISE EXCEPTION 'cliente puede asignar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;`);
 console.log('OK: tarjeta propia, destino, idempotencia, reversión y aislamiento (PGlite)');
 }finally{await db.close()}})().catch(e=>{console.error(e);process.exitCode=1});
