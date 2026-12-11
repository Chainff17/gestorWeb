-- Detalles exclusivamente para las operaciones autorizadas del cliente. No expone SMS ni notas privadas.
CREATE OR REPLACE FUNCTION public.gestor_portal_cliente() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE a public.gestor_accesos_cliente%ROWTYPE; snap jsonb; c jsonb; movs jsonb; recientes jsonb; resultado jsonb;
BEGIN
 SELECT * INTO a FROM public.gestor_accesos_cliente WHERE usuario_id=auth.uid() AND estado='activo';
 IF NOT FOUND THEN RAISE EXCEPTION 'acceso no disponible' USING ERRCODE='42501'; END IF;
 SELECT payload INTO snap FROM public.gestor_snapshots WHERE user_id=a.propietario_id;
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
 resultado:=jsonb_build_object('nombre',c->'nombre');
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
