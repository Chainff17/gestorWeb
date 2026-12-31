-- Las tarjetas propias se almacenan aparte del snapshot y del saldo de clientes.
-- Versiones antiguas de la aplicación no pueden borrar estos movimientos al sincronizar.
CREATE TABLE public.gestor_tarjetas_propias (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 nombre text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80),
 ultimos text NOT NULL CHECK (ultimos ~ '^[0-9]{4}$'),
 creado_en timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id, ultimos), UNIQUE(user_id,id)
);
CREATE TABLE public.gestor_entradas_tarjeta_propia (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 tarjeta_id uuid NOT NULL,
 sms_id uuid NOT NULL REFERENCES public.gestor_sms_bpa(id),
 monto numeric(11,2) NOT NULL CHECK (monto > 0),
 fecha date NOT NULL,
 referencia text NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT now(),
 revertido_en timestamptz,
 FOREIGN KEY(user_id,tarjeta_id) REFERENCES public.gestor_tarjetas_propias(user_id,id)
);
CREATE UNIQUE INDEX gestor_entrada_tarjeta_sms_activa ON public.gestor_entradas_tarjeta_propia(sms_id) WHERE revertido_en IS NULL;
ALTER TABLE public.gestor_tarjetas_propias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestor_entradas_tarjeta_propia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_tarjetas_propias, public.gestor_entradas_tarjeta_propia FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.gestor_crear_tarjeta_propia(p_nombre text,p_ultimos text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); tarjeta uuid;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 IF p_nombre IS NULL OR char_length(btrim(p_nombre)) NOT BETWEEN 1 AND 80 OR p_ultimos IS NULL OR p_ultimos !~ '^[0-9]{4}$' THEN RAISE EXCEPTION 'datos de tarjeta inválidos' USING ERRCODE='22023'; END IF;
 INSERT INTO public.gestor_tarjetas_propias(user_id,nombre,ultimos) VALUES(u,btrim(p_nombre),p_ultimos)
 ON CONFLICT(user_id,ultimos) DO NOTHING RETURNING id INTO tarjeta;
 IF tarjeta IS NULL THEN RETURN jsonb_build_object('ok',false,'error','ultimos_existentes'); END IF;
 RETURN jsonb_build_object('ok',true,'id',tarjeta);
END $$;

CREATE FUNCTION public.gestor_listar_tarjetas_propias() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); resultado jsonb;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'nombre',t.nombre,'ultimos',t.ultimos,
   'saldo',coalesce((SELECT sum(e.monto) FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=t.id AND e.revertido_en IS NULL),0),
   'entradas',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'fecha',x.fecha,'monto',x.monto,'referencia',x.referencia,'revertido',x.revertido_en IS NOT NULL) ORDER BY x.creado_en DESC,x.id DESC)
     FROM (SELECT * FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=t.id ORDER BY e.creado_en DESC,e.id DESC LIMIT 50) x),'[]'::jsonb)) ORDER BY t.creado_en,t.id),'[]'::jsonb)
 INTO resultado FROM public.gestor_tarjetas_propias t WHERE t.user_id=u;
 RETURN resultado;
END $$;

-- El SMS se bloquea antes que la tarjeta en todas las rutas. La entrada y el
-- cambio de estado se confirman juntos; nunca se toca el snapshot de clientes.
CREATE FUNCTION public.gestor_asignar_sms_tarjeta_propia(p_sms uuid,p_tarjeta uuid,p_saldo_esperado numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); sms public.gestor_sms_bpa%ROWTYPE; tarjeta public.gestor_tarjetas_propias%ROWTYPE; entrada uuid;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO sms FROM public.gestor_sms_bpa WHERE id=p_sms AND user_id=u FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','no_disponible'); END IF;
 IF sms.estado <> 'pendiente' THEN RETURN jsonb_build_object('ok',false,'error','ya_registrado'); END IF;
 SELECT * INTO tarjeta FROM public.gestor_tarjetas_propias WHERE id=p_tarjeta AND user_id=u FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','tarjeta_no_disponible'); END IF;
 IF sms.tipo IS DISTINCT FROM 'tarjeta' OR sms.destino IS DISTINCT FROM tarjeta.ultimos THEN RETURN jsonb_build_object('ok',false,'error','destino_no_coincide'); END IF;
 IF p_saldo_esperado IS NULL OR p_saldo_esperado IS DISTINCT FROM (SELECT coalesce(sum(e.monto),0) FROM public.gestor_entradas_tarjeta_propia e WHERE e.user_id=u AND e.tarjeta_id=tarjeta.id AND e.revertido_en IS NULL) THEN RETURN jsonb_build_object('ok',false,'error','saldo_cambio'); END IF;
 IF p_saldo_esperado + sms.monto > 9000000000000 THEN RETURN jsonb_build_object('ok',false,'error','limite_saldo'); END IF;
 INSERT INTO public.gestor_entradas_tarjeta_propia(user_id,tarjeta_id,sms_id,monto,fecha,referencia)
 VALUES(u,tarjeta.id,sms.id,sms.monto,sms.fecha,sms.referencia) RETURNING id INTO entrada;
 UPDATE public.gestor_sms_bpa SET estado='registrado',operacion_id='tarjeta-propia:'||entrada::text WHERE id=sms.id AND user_id=u;
 RETURN jsonb_build_object('ok',true,'id',entrada);
END $$;

-- La reversión conserva la auditoría y devuelve el SMS a Pendientes de forma atómica.
CREATE FUNCTION public.gestor_revertir_entrada_tarjeta_propia(p_entrada uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); sms_id uuid; sms public.gestor_sms_bpa%ROWTYPE; entrada public.gestor_entradas_tarjeta_propia%ROWTYPE;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 SELECT e.sms_id INTO sms_id FROM public.gestor_entradas_tarjeta_propia e WHERE e.id=p_entrada AND e.user_id=u;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','no_disponible'); END IF;
 SELECT * INTO sms FROM public.gestor_sms_bpa WHERE id=sms_id AND user_id=u FOR UPDATE;
 SELECT * INTO entrada FROM public.gestor_entradas_tarjeta_propia WHERE id=p_entrada AND user_id=u FOR UPDATE;
 IF sms.id IS NULL OR entrada.id IS NULL OR entrada.revertido_en IS NOT NULL OR sms.estado<>'registrado' OR sms.operacion_id IS DISTINCT FROM 'tarjeta-propia:'||entrada.id::text THEN RETURN jsonb_build_object('ok',false,'error','ya_procesado'); END IF;
 PERFORM 1 FROM public.gestor_tarjetas_propias WHERE id=entrada.tarjeta_id AND user_id=u FOR UPDATE;
 UPDATE public.gestor_entradas_tarjeta_propia SET revertido_en=now() WHERE id=entrada.id;
 UPDATE public.gestor_sms_bpa SET estado='pendiente',operacion_id=NULL WHERE id=sms.id;
 RETURN jsonb_build_object('ok',true);
END $$;

REVOKE ALL ON FUNCTION public.gestor_crear_tarjeta_propia(text,text),public.gestor_listar_tarjetas_propias(),public.gestor_asignar_sms_tarjeta_propia(uuid,uuid,numeric),public.gestor_revertir_entrada_tarjeta_propia(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_crear_tarjeta_propia(text,text),public.gestor_listar_tarjetas_propias(),public.gestor_asignar_sms_tarjeta_propia(uuid,uuid,numeric),public.gestor_revertir_entrada_tarjeta_propia(uuid) TO authenticated;
