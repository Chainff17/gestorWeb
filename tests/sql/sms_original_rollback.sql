-- Solo datos sintéticos; todo se revierte, incluidas las cuentas de prueba.
BEGIN;
DO $$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); item uuid; r jsonb; t text;
BEGIN
 INSERT INTO auth.users(id) VALUES(a),(b);
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 PERFORM set_config('role','authenticated',true);
 r := public.gestor_recibir_sms_bpa_v2('TESTORIG',DATE '2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL);
 IF r->>'ok' <> 'true' THEN RAISE EXCEPTION 'v2 fallo'; END IF;
 SELECT id INTO item FROM public.gestor_sms_bpa WHERE referencia='TESTORIG';
 r := public.gestor_recibir_sms_bpa_v3('TESTORIG',DATE '2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL,E'linea uno\nlinea dos');
 IF r->>'ok' <> 'true' THEN RAISE EXCEPTION 'v3 fallo'; END IF;
 SELECT texto_original INTO t FROM public.gestor_sms_bpa WHERE id=item;
 IF t IS DISTINCT FROM E'linea uno\nlinea dos' THEN RAISE EXCEPTION 'original diferente'; END IF;
 r := public.gestor_recibir_sms_bpa_v3('TESTORIG',DATE '2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL,E'linea uno\nlinea dos');
 IF r->>'ok' <> 'true' OR (SELECT count(*) FROM public.gestor_sms_bpa) <> 1 THEN RAISE EXCEPTION 'reintento fallo'; END IF;
 r := public.gestor_recibir_sms_bpa_v3('TESTORIG',DATE '2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL,'distinto');
 IF r->>'error' <> 'texto_conflictivo' OR (SELECT texto_original FROM public.gestor_sms_bpa WHERE id=item) IS DISTINCT FROM t THEN RAISE EXCEPTION 'conflicto original'; END IF;
 r := public.gestor_recibir_sms_bpa_v3('TESTORIG',DATE '2025-12-02',51,'1111','tarjeta','sms',NULL,NULL,'distinto');
 IF r->>'error' <> 'referencia_conflictiva' THEN RAISE EXCEPTION 'conflicto metadatos'; END IF;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 IF EXISTS(SELECT 1 FROM public.gestor_sms_bpa WHERE id=item) THEN RAISE EXCEPTION 'aislamiento RLS falló'; END IF;
END $$;
ROLLBACK;
