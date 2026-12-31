-- Se conserva la API anterior estricta para versiones anteriores. La nueva API
-- exige confirmar expresamente cuando el destino no coincide o es un monedero.
ALTER TABLE public.gestor_entradas_tarjeta_propia
  ADD COLUMN destino_distinto boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.gestor_asignar_sms_tarjeta_propia_v2(
 p_sms uuid, p_tarjeta uuid, p_saldo_esperado numeric, p_confirmar_destino_distinto boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); sms public.gestor_sms_bpa%ROWTYPE; tarjeta public.gestor_tarjetas_propias%ROWTYPE; entrada uuid; distinto boolean;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO sms FROM public.gestor_sms_bpa WHERE id=p_sms AND user_id=u FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','no_disponible'); END IF;
 IF sms.estado <> 'pendiente' THEN RETURN jsonb_build_object('ok',false,'error','ya_registrado'); END IF;
 SELECT * INTO tarjeta FROM public.gestor_tarjetas_propias WHERE id=p_tarjeta AND user_id=u FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','tarjeta_no_disponible'); END IF;
 distinto := sms.tipo IS DISTINCT FROM 'tarjeta' OR sms.destino IS DISTINCT FROM tarjeta.ultimos;
 IF distinto AND p_confirmar_destino_distinto IS DISTINCT FROM true THEN RETURN jsonb_build_object('ok',false,'error','confirmacion_destino'); END IF;
 IF p_saldo_esperado IS NULL OR p_saldo_esperado IS DISTINCT FROM (SELECT coalesce(sum(e.monto),0) FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=tarjeta.id AND e.revertido_en IS NULL) THEN RETURN jsonb_build_object('ok',false,'error','saldo_cambio'); END IF;
 IF p_saldo_esperado + sms.monto > 9000000000000 THEN RETURN jsonb_build_object('ok',false,'error','limite_saldo'); END IF;
 INSERT INTO public.gestor_entradas_tarjeta_propia(user_id,tarjeta_id,sms_id,monto,fecha,referencia,destino_distinto)
 VALUES(u,tarjeta.id,sms.id,sms.monto,sms.fecha,sms.referencia,distinto) RETURNING id INTO entrada;
 UPDATE public.gestor_sms_bpa SET estado='registrado',operacion_id='tarjeta-propia:'||entrada::text WHERE id=sms.id AND user_id=u;
 RETURN jsonb_build_object('ok',true,'id',entrada);
END $$;
REVOKE ALL ON FUNCTION public.gestor_asignar_sms_tarjeta_propia_v2(uuid,uuid,numeric,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_asignar_sms_tarjeta_propia_v2(uuid,uuid,numeric,boolean) TO authenticated;

-- El historial señala las asignaciones cuyo destino no coincidía.
CREATE OR REPLACE FUNCTION public.gestor_listar_tarjetas_propias() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); resultado jsonb;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'nombre',t.nombre,'ultimos',t.ultimos,
   'saldo',coalesce((SELECT sum(e.monto) FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=t.id AND e.revertido_en IS NULL),0),
   'entradas',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'fecha',x.fecha,'monto',x.monto,'referencia',x.referencia,'revertido',x.revertido_en IS NOT NULL,'destino_distinto',x.destino_distinto) ORDER BY x.creado_en DESC,x.id DESC)
     FROM (SELECT * FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=t.id ORDER BY e.creado_en DESC,e.id DESC LIMIT 50) x),'[]'::jsonb)) ORDER BY t.creado_en,t.id),'[]'::jsonb)
 INTO resultado FROM public.gestor_tarjetas_propias t WHERE t.user_id=u;
 RETURN resultado;
END $$;
REVOKE ALL ON FUNCTION public.gestor_listar_tarjetas_propias() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_listar_tarjetas_propias() TO authenticated;
