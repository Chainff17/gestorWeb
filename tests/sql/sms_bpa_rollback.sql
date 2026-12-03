-- Ejecutar exclusivamente en un proyecto de prueba o mediante una transacción revertida.
-- Inserta usuarios sintéticos que nunca salen de esta transacción.
BEGIN;
DO $$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); item uuid; respuesta jsonb;
  inicial jsonb := '{"clientes":[],"recibos":[],"transferencias":[],"finanzas":[]}'::jsonb; nuevo jsonb;
BEGIN
 INSERT INTO auth.users(id) VALUES(a),(b);
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 PERFORM set_config('role','authenticated',true);
 respuesta := public.gestor_recibir_sms_bpa('TEST123',date '2025-12-02',50.25,'1111');
 IF respuesta->>'ok' <> 'true' THEN RAISE EXCEPTION 'ingreso falló'; END IF;
 respuesta := public.gestor_recibir_sms_bpa('TEST123',date '2025-12-02',50.25,'1111');
 IF respuesta->>'ok' <> 'true' OR (SELECT count(*) FROM public.gestor_sms_bpa) <> 1 THEN RAISE EXCEPTION 'duplicación falló'; END IF;
 respuesta := public.gestor_recibir_sms_bpa('TEST123',date '2025-12-02',60.00,'1111');
 IF respuesta->>'error' <> 'referencia_conflictiva' THEN RAISE EXCEPTION 'referencia conflictiva aceptada'; END IF;
 SELECT id INTO item FROM public.gestor_sms_bpa;
 respuesta := public.guardar_gestor_snapshot(inicial,NULL);
 IF respuesta->>'ok' <> 'true' THEN RAISE EXCEPTION 'snapshot inicial falló'; END IF;
 nuevo := jsonb_set(inicial,'{transferencias}',jsonb_build_array(jsonb_build_object('id','test-op','smsBpaId',item,'monto',50.25)));
 respuesta := public.gestor_registrar_sms_bpa(item,0,nuevo,'test-op');
 IF respuesta->>'error' <> 'conflicto' OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=item) <> 'pendiente' THEN RAISE EXCEPTION 'CAS no protegió'; END IF;
 respuesta := public.gestor_registrar_sms_bpa(item,1,nuevo,'test-op');
 IF respuesta->>'ok' <> 'true' OR (SELECT estado FROM public.gestor_sms_bpa WHERE id=item) <> 'registrado' THEN RAISE EXCEPTION 'registro atómico falló'; END IF;
 respuesta := public.gestor_registrar_sms_bpa(item,2,nuevo,'test-op');
 IF respuesta->>'error' <> 'ya_registrado' THEN RAISE EXCEPTION 'repetición aceptada'; END IF;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 IF (SELECT count(*) FROM public.gestor_sms_bpa) <> 0 THEN RAISE EXCEPTION 'aislamiento RLS falló'; END IF;
 BEGIN PERFORM public.gestor_registrar_sms_bpa(item,2,nuevo,'test-op'); RAISE EXCEPTION 'acceso cruzado permitido'; EXCEPTION WHEN no_data_found THEN NULL; END;
END $$;
ROLLBACK;
