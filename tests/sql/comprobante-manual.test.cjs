// Prueba aislada: usa migraciones reales en PostgreSQL embebido, sin producción.
const fs=require('node:fs'),{PGlite}=require('@electric-sql/pglite');
(async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
   CREATE TABLE auth.users(id uuid PRIMARY KEY);
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   CREATE TABLE public.test_snapshot(user_id uuid PRIMARY KEY, revision bigint NOT NULL, payload jsonb);
   CREATE FUNCTION public.guardar_gestor_snapshot(p_payload jsonb,p_revision bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
   DECLARE n bigint; BEGIN UPDATE public.test_snapshot SET payload=p_payload,revision=revision+1 WHERE user_id=auth.uid() AND revision=p_revision RETURNING revision INTO n;
   IF n IS NULL THEN RETURN '{"ok":false}'::jsonb; END IF; RETURN jsonb_build_object('ok',true,'revision',n); END $$;
   GRANT USAGE ON SCHEMA auth,public TO authenticated; GRANT SELECT ON public.test_snapshot TO authenticated;`);
  for(const file of ['202612030004_sms_bpa.sql','202612040005_sms_bpa_monedero.sql','202612050006_sms_bpa_original.sql']) await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
  await db.exec(`INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
   INSERT INTO public.test_snapshot VALUES ('00000000-0000-0000-0000-000000000001',1,'{"clientes":[],"transferencias":[]}'::jsonb);
   SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false); SET ROLE authenticated;
   DO $$ DECLARE r jsonb; v_id uuid; payload jsonb; BEGIN
    r:=public.gestor_recibir_sms_bpa_v2('T123TEST','2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL);
    IF r->>'estado'<>'pendiente' OR r->>'ok'<>'true' THEN RAISE EXCEPTION 'recepción falló %',r; END IF;
    r:=public.gestor_recibir_sms_bpa_v2('T123TEST','2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL);
    IF r->>'estado'<>'pendiente' OR (SELECT count(*) FROM public.gestor_sms_bpa)<>1 THEN RAISE EXCEPTION 'recepción no idempotente'; END IF;
    r:=public.gestor_recibir_sms_bpa_v2('T123TEST','2025-12-02',51.25,'1111','tarjeta','sms',NULL,NULL);
    IF r->>'error'<>'referencia_conflictiva' THEN RAISE EXCEPTION 'conflicto de referencia no detectado'; END IF;
    SELECT t.id INTO v_id FROM public.gestor_sms_bpa t WHERE referencia='T123TEST' AND texto_original IS NULL;
    IF v_id IS NULL THEN RAISE EXCEPTION 'se conservó texto o falta fila'; END IF;
    payload:=jsonb_build_object('clientes','[]'::jsonb,'transferencias',jsonb_build_array(jsonb_build_object('id','operacion','smsBpaId',v_id::text,'monto',50.25,'plantillaBpa','Mensaje adaptado [SALDO DE GESTOR]')));
    r:=public.gestor_registrar_sms_bpa(v_id,0,payload,'operacion');
    IF r->>'error'<>'conflicto' OR (SELECT estado FROM public.gestor_sms_bpa WHERE gestor_sms_bpa.id=v_id)<>'pendiente' THEN RAISE EXCEPTION 'revisión obsoleta modificó fila'; END IF;
    r:=public.gestor_registrar_sms_bpa(v_id,1,payload,'operacion');
    IF r->>'ok'<>'true' OR r->>'revision'<>'2' OR (SELECT estado FROM public.gestor_sms_bpa WHERE gestor_sms_bpa.id=v_id)<>'registrado' THEN RAISE EXCEPTION 'asignación no atómica %',r; END IF;
    IF (SELECT s.payload->'transferencias'->0->>'plantillaBpa' FROM public.test_snapshot s WHERE s.user_id=auth.uid()) <> 'Mensaje adaptado [SALDO DE GESTOR]' THEN RAISE EXCEPTION 'plantilla no conservada'; END IF;
    r:=public.gestor_recibir_sms_bpa_v2('T123TEST','2025-12-02',50.25,'1111','tarjeta','sms',NULL,NULL);
    IF r->>'estado'<>'registrado' THEN RAISE EXCEPTION 'detección tardía no reconoce registro'; END IF;
    r:=public.gestor_registrar_sms_bpa(v_id,2,payload,'operacion'); IF r->>'error'<>'ya_registrado' THEN RAISE EXCEPTION 'permitió doble asignación'; END IF;
    r:=public.gestor_recibir_sms_bpa_v2('BR000TEST','2025-12-03',100.25,'2222','monedero','usuario','5350002222','TMW000TEST');
    IF r->>'estado'<>'pendiente' THEN RAISE EXCEPTION 'recepción de monedero falló'; END IF;
   END $$;
   SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
   DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.gestor_sms_bpa) THEN RAISE EXCEPTION 'RLS filtró datos de otra cuenta'; END IF; END $$;`);
  console.log('OK: RPC reales de recepción idempotente, asignación atómica y aislamiento (PGlite)');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
