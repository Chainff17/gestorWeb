-- Medios de contacto indicados voluntariamente por el gestor para sus clientes.
CREATE TABLE public.gestor_contactos_portal (
  propietario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  whatsapp text CHECK (whatsapp IS NULL OR whatsapp ~ '^[1-9][0-9]{7,14}$'),
  correo text CHECK (correo IS NULL OR (length(correo)<=254 AND correo ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision>0)
);
ALTER TABLE public.gestor_contactos_portal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_contactos_portal FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.gestor_leer_contacto_portal() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); r jsonb;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) OR NOT EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('whatsapp',whatsapp,'correo',correo,'revision',revision) INTO r FROM public.gestor_contactos_portal WHERE propietario_id=u;
 RETURN COALESCE(r,jsonb_build_object('whatsapp',NULL,'correo',NULL,'revision',0));
END $$;
REVOKE ALL ON FUNCTION public.gestor_leer_contacto_portal() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_leer_contacto_portal() TO authenticated;

CREATE FUNCTION public.gestor_guardar_contacto_portal(p_whatsapp text,p_correo text,p_revision bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); v bigint; w text:=NULLIF(trim(p_whatsapp),''); e text:=NULLIF(trim(p_correo),'');
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) OR NOT EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 IF p_revision IS NULL OR p_revision<0 OR (w IS NOT NULL AND w !~ '^[1-9][0-9]{7,14}$') OR (e IS NOT NULL AND (length(e)>254 OR e !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$')) THEN RAISE EXCEPTION 'contacto inválido' USING ERRCODE='22023'; END IF;
 UPDATE public.gestor_contactos_portal SET whatsapp=w,correo=e,revision=revision+1 WHERE propietario_id=u AND revision=p_revision RETURNING revision INTO v;
 IF v IS NULL AND p_revision=0 THEN
   INSERT INTO public.gestor_contactos_portal(propietario_id,whatsapp,correo) VALUES(u,w,e) ON CONFLICT(propietario_id) DO NOTHING RETURNING revision INTO v;
 END IF;
 IF v IS NULL THEN RETURN jsonb_build_object('ok',false); END IF;
 RETURN jsonb_build_object('ok',true,'revision',v);
END $$;
REVOKE ALL ON FUNCTION public.gestor_guardar_contacto_portal(text,text,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_guardar_contacto_portal(text,text,bigint) TO authenticated;

CREATE FUNCTION public.gestor_contacto_para_cliente() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE a public.gestor_accesos_cliente%ROWTYPE; r jsonb;
BEGIN
 SELECT * INTO a FROM public.gestor_accesos_cliente WHERE usuario_id=auth.uid() AND estado='activo';
 IF NOT FOUND THEN RAISE EXCEPTION 'acceso no disponible' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.gestor_snapshots s CROSS JOIN LATERAL jsonb_array_elements(s.payload->'clientes') c
  WHERE s.user_id=a.propietario_id AND c->>'id'=a.cliente_id AND COALESCE((c->>'archivado')::boolean,false)=false
  AND (SELECT count(*) FROM jsonb_array_elements(s.payload->'clientes') cc WHERE cc->>'id'=a.cliente_id)=1) THEN RAISE EXCEPTION 'ficha no disponible' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('whatsapp',whatsapp,'correo',correo) INTO r FROM public.gestor_contactos_portal WHERE propietario_id=a.propietario_id;
 RETURN COALESCE(r,jsonb_build_object('whatsapp',NULL,'correo',NULL));
END $$;
REVOKE ALL ON FUNCTION public.gestor_contacto_para_cliente() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_contacto_para_cliente() TO authenticated;

-- Hora de la última sincronización del snapshot del propio gestor.
-- Detalles exclusivamente para las operaciones autorizadas del cliente. No expone SMS ni notas privadas.
CREATE OR REPLACE FUNCTION public.gestor_portal_cliente() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE a public.gestor_accesos_cliente%ROWTYPE; snap jsonb; c jsonb; movs jsonb; recientes jsonb; resultado jsonb; sincronizado timestamptz;
BEGIN
 SELECT * INTO a FROM public.gestor_accesos_cliente WHERE usuario_id=auth.uid() AND estado='activo';
 IF NOT FOUND THEN RAISE EXCEPTION 'acceso no disponible' USING ERRCODE='42501'; END IF;
 SELECT payload,updated_at INTO snap,sincronizado FROM public.gestor_snapshots WHERE user_id=a.propietario_id;
 IF (SELECT count(*) FROM jsonb_array_elements(COALESCE(snap->'clientes','[]'::jsonb)) WHERE value->>'id'=a.cliente_id)<>1 THEN RAISE EXCEPTION 'ficha no disponible' USING ERRCODE='42501'; END IF;
 SELECT value INTO c FROM jsonb_array_elements(COALESCE(snap->'clientes','[]'::jsonb)) WHERE value->>'id'=a.cliente_id;
 IF c IS NULL OR COALESCE((c->>'archivado')::boolean,false) THEN RAISE EXCEPTION 'ficha no disponible' USING ERRCODE='42501'; END IF;
 IF a.ver_recientes OR a.ver_historial THEN
 SELECT COALESCE(jsonb_agg(x.obj ORDER BY x.fecha DESC NULLS LAST), '[]'::jsonb) INTO movs FROM (
  SELECT CASE WHEN (v->>'fecha') ~ '^[0-9]{1,16}$' THEN (v->>'fecha')::bigint ELSE NULL END fecha,
   jsonb_strip_nulls(jsonb_build_object('tipo','recibo','fecha',v->'fecha','monto',v->'monto',
    'numeroOp',CASE WHEN v->>'numeroOp' ~ '^[0-9]{1,12}$' THEN v->>'numeroOp' END,
    'comision',CASE WHEN jsonb_typeof(v->'comision')='number' THEN v->'comision' END,
    'neto',v->'neto')) obj
  FROM jsonb_array_elements(COALESCE(snap->'recibos','[]'::jsonb)) v WHERE v->>'clienteId'=a.cliente_id
  UNION ALL
  SELECT CASE WHEN (v->>'fecha') ~ '^[0-9]{1,16}$' THEN (v->>'fecha')::bigint ELSE NULL END,
   jsonb_strip_nulls(jsonb_build_object('tipo','transferencia','fecha',v->'fecha','monto',v->'monto',
    'numeroOp',CASE WHEN v->>'numeroOp' ~ '^[0-9]{1,12}$' THEN v->>'numeroOp' END,
    'tipoDestino',CASE WHEN v->>'tipoDestino' IN ('tarjeta','monedero') THEN v->>'tipoDestino' END,
    'banco',CASE WHEN jsonb_typeof(v->'banco')='string' AND length(v->>'banco') BETWEEN 1 AND 80 THEN v->>'banco' END,
    'destino',CASE WHEN jsonb_typeof(v->'numeroDestino')='string' AND length(v->>'numeroDestino')<=128
      AND length(regexp_replace(v->>'numeroDestino','[^0-9]','','g'))>=4
      THEN '•••• ' || right(regexp_replace(v->>'numeroDestino','[^0-9]','','g'),4) END,
    'referencia',CASE WHEN v->>'referenciaBpa' ~ '^[A-Za-z0-9-]{1,80}$' THEN v->>'referenciaBpa' END,
    'saldoRestante',CASE WHEN a.ver_saldo AND jsonb_typeof(v->'saldoAntes')='number' AND jsonb_typeof(v->'monto')='number'
      THEN (v->>'saldoAntes')::numeric - (v->>'monto')::numeric END))
  FROM jsonb_array_elements(COALESCE(snap->'transferencias','[]'::jsonb)) v WHERE v->>'clienteId'=a.cliente_id
 ) x;
 END IF;
 resultado:=jsonb_build_object('nombre',c->'nombre','sincronizadoEn',sincronizado);
 IF a.ver_saldo THEN resultado:=resultado || jsonb_build_object('saldo',c->'saldo'); END IF;
 IF a.ver_recientes THEN
   SELECT COALESCE(jsonb_agg(value ORDER BY ord), '[]'::jsonb) INTO recientes FROM (SELECT value,ord FROM jsonb_array_elements(movs) WITH ORDINALITY AS e(value,ord) ORDER BY ord LIMIT 3) ultimos;
   resultado:=resultado || jsonb_build_object('recientes',recientes);
 END IF;
 IF a.ver_historial THEN resultado:=resultado || jsonb_build_object('movimientos',movs); END IF;
 RETURN resultado;
END $$;
REVOKE ALL ON FUNCTION public.gestor_portal_cliente() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_portal_cliente() TO authenticated;
