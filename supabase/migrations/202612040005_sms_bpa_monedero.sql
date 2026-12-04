-- Conserva la API anterior, las operaciones existentes y sus referencias.
-- El móvil del monedero se guarda únicamente para poder mostrar el dato solicitado.
ALTER TABLE public.gestor_sms_bpa ADD COLUMN tipo text NOT NULL DEFAULT 'tarjeta' CHECK (tipo IN ('tarjeta','monedero'));
ALTER TABLE public.gestor_sms_bpa ADD COLUMN fecha_fuente text NOT NULL DEFAULT 'sms' CHECK (fecha_fuente IN ('sms','recepcion','usuario'));
ALTER TABLE public.gestor_sms_bpa ADD COLUMN destino_completo text;
ALTER TABLE public.gestor_sms_bpa ADD COLUMN id_monedero text;
ALTER TABLE public.gestor_sms_bpa ADD CONSTRAINT gestor_sms_bpa_datos_tipo CHECK (
  (tipo='tarjeta' AND fecha_fuente='sms' AND destino_completo IS NULL AND id_monedero IS NULL)
  OR
  (tipo='monedero' AND fecha_fuente IN ('recepcion','usuario') AND destino_completo IS NOT NULL AND id_monedero IS NOT NULL AND destino_completo ~ '^(53)?[0-9]{8}$'
    AND right(destino_completo,4)=destino AND id_monedero ~ '^[A-Za-z0-9-]{1,80}$')
);

CREATE FUNCTION public.gestor_recibir_sms_bpa_v2(
 p_referencia text, p_fecha date, p_monto numeric, p_destino text,
 p_tipo text, p_fecha_fuente text, p_destino_completo text, p_id_monedero text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
DECLARE uid uuid := auth.uid(); fila public.gestor_sms_bpa%ROWTYPE;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
 IF p_monto IS NULL OR p_monto <= 0 OR p_monto > 999999999.99 OR p_monto <> round(p_monto,2) THEN RAISE EXCEPTION 'invalid amount' USING ERRCODE = '22023'; END IF;
 INSERT INTO public.gestor_sms_bpa(user_id, referencia, fecha, monto, destino, tipo, fecha_fuente, destino_completo, id_monedero)
 VALUES(uid,p_referencia,p_fecha,p_monto,p_destino,p_tipo,p_fecha_fuente,p_destino_completo,p_id_monedero)
 ON CONFLICT (user_id, referencia) DO NOTHING;
 SELECT * INTO STRICT fila FROM public.gestor_sms_bpa WHERE user_id=uid AND referencia=p_referencia;
 IF fila.fecha IS DISTINCT FROM p_fecha OR fila.monto IS DISTINCT FROM p_monto OR fila.destino IS DISTINCT FROM p_destino
    OR fila.tipo IS DISTINCT FROM p_tipo OR fila.destino_completo IS DISTINCT FROM p_destino_completo OR fila.id_monedero IS DISTINCT FROM p_id_monedero THEN
   RETURN jsonb_build_object('ok',false,'error','referencia_conflictiva');
 END IF;
 RETURN jsonb_build_object('ok',true,'estado',fila.estado);
END;
$$;
REVOKE ALL ON FUNCTION public.gestor_recibir_sms_bpa_v2(text,date,numeric,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestor_recibir_sms_bpa_v2(text,date,numeric,text,text,text,text,text) TO authenticated;
