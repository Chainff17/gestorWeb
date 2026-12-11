-- Una única proyección para el cliente activo y la vista previa del propio gestor.
-- No se concede acceso directo a la función interna.
CREATE FUNCTION public.gestor_proyeccion_portal_interna(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE a public.gestor_accesos_cliente%ROWTYPE; snap jsonb; c jsonb; movs jsonb; recientes jsonb; resultado jsonb; sincronizado timestamptz;
BEGIN
 SELECT * INTO a FROM public.gestor_accesos_cliente WHERE id=p_id AND estado IN ('pendiente','activo');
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
REVOKE ALL ON FUNCTION public.gestor_proyeccion_portal_interna(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.gestor_portal_cliente() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_id uuid;
BEGIN
 SELECT id INTO v_id FROM public.gestor_accesos_cliente WHERE usuario_id=auth.uid() AND estado='activo';
 IF v_id IS NULL THEN RAISE EXCEPTION 'acceso no disponible' USING ERRCODE='42501'; END IF;
 RETURN public.gestor_proyeccion_portal_interna(v_id);
END $$;
REVOKE ALL ON FUNCTION public.gestor_portal_cliente() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_portal_cliente() TO authenticated;
CREATE FUNCTION public.gestor_vista_previa_cliente(p_cliente_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_id uuid; v_estado text; v_contacto jsonb; u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) OR NOT EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT id,estado INTO v_id,v_estado FROM public.gestor_accesos_cliente WHERE propietario_id=u AND cliente_id=p_cliente_id AND estado IN ('pendiente','activo');
 IF v_id IS NULL THEN RAISE EXCEPTION 'acceso no disponible' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('whatsapp',whatsapp,'correo',correo) INTO v_contacto FROM public.gestor_contactos_portal WHERE propietario_id=u;
 RETURN jsonb_build_object('proyeccion',public.gestor_proyeccion_portal_interna(v_id),'contacto',COALESCE(v_contacto,'{}'::jsonb),'estado',v_estado);
END $$;
REVOKE ALL ON FUNCTION public.gestor_vista_previa_cliente(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_vista_previa_cliente(text) TO authenticated;
