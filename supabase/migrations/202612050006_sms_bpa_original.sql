-- Texto original opcional, no se reconstruyen ni se alteran registros anteriores.
ALTER TABLE public.gestor_sms_bpa ADD COLUMN texto_original text
  CHECK (texto_original IS NULL OR char_length(texto_original) BETWEEN 1 AND 4000);

-- Idempotencia y coincidencia de metadatos de v2; no sobreescribir un original diferente.
CREATE FUNCTION public.gestor_recibir_sms_bpa_v3(
 p_referencia text, p_fecha date, p_monto numeric, p_destino text,
 p_tipo text, p_fecha_fuente text, p_destino_completo text, p_id_monedero text,
 p_texto_original text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
DECLARE uid uuid := auth.uid(); resultado jsonb; fila public.gestor_sms_bpa%ROWTYPE;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
 IF p_texto_original IS NOT NULL AND char_length(p_texto_original) NOT BETWEEN 1 AND 4000 THEN
   RAISE EXCEPTION 'invalid message length' USING ERRCODE = '22023';
 END IF;
 resultado := public.gestor_recibir_sms_bpa_v2(p_referencia,p_fecha,p_monto,p_destino,p_tipo,p_fecha_fuente,p_destino_completo,p_id_monedero);
 IF resultado->>'ok' IS DISTINCT FROM 'true' THEN RETURN resultado; END IF;
 SELECT * INTO STRICT fila FROM public.gestor_sms_bpa WHERE user_id=uid AND referencia=p_referencia FOR UPDATE;
 IF p_texto_original IS NOT NULL THEN
   IF fila.texto_original IS NOT NULL AND fila.texto_original IS DISTINCT FROM p_texto_original THEN
     RETURN jsonb_build_object('ok',false,'error','texto_conflictivo');
   END IF;
   IF fila.texto_original IS NULL THEN
     UPDATE public.gestor_sms_bpa SET texto_original=p_texto_original WHERE id=fila.id;
   END IF;
 END IF;
 RETURN resultado;
END;
$$;
REVOKE ALL ON FUNCTION public.gestor_recibir_sms_bpa_v3(text,date,numeric,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestor_recibir_sms_bpa_v3(text,date,numeric,text,text,text,text,text,text) TO authenticated;
