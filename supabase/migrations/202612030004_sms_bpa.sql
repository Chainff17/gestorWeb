-- Bandeja de comprobantes BPA. No modifica saldos hasta que se apruebe.
-- La referencia se conserva para hacer idempotentes los reintentos.
CREATE TABLE public.gestor_sms_bpa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referencia text NOT NULL CHECK (referencia ~ '^[A-Za-z0-9-]{1,80}$'),
  fecha date NOT NULL CHECK (fecha BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
  monto numeric(11,2) NOT NULL CHECK (monto > 0),
  destino text NOT NULL CHECK (destino ~ '^[0-9]{4}$'),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','registrado')),
  operacion_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, referencia),
  CHECK ((estado = 'pendiente' AND operacion_id IS NULL) OR (estado = 'registrado' AND operacion_id IS NOT NULL))
);
ALTER TABLE public.gestor_sms_bpa ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_sms_bpa FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gestor_sms_bpa TO authenticated;
CREATE POLICY "Ver SMS propios" ON public.gestor_sms_bpa FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE FUNCTION public.gestor_recibir_sms_bpa(p_referencia text, p_fecha date, p_monto numeric, p_destino text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
DECLARE uid uuid := auth.uid(); fila public.gestor_sms_bpa%ROWTYPE;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.gestor_sms_bpa(user_id, referencia, fecha, monto, destino)
    VALUES (uid,p_referencia,p_fecha,p_monto,p_destino)
    ON CONFLICT (user_id, referencia) DO NOTHING;
  SELECT * INTO STRICT fila FROM public.gestor_sms_bpa WHERE user_id=uid AND referencia=p_referencia;
  IF fila.fecha IS DISTINCT FROM p_fecha OR fila.monto IS DISTINCT FROM p_monto OR fila.destino IS DISTINCT FROM p_destino THEN
    RETURN jsonb_build_object('ok',false,'error','referencia_conflictiva');
  END IF;
  RETURN jsonb_build_object('ok',true,'estado',fila.estado);
END;
$$;
REVOKE ALL ON FUNCTION public.gestor_recibir_sms_bpa(text,date,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestor_recibir_sms_bpa(text,date,numeric,text) TO authenticated;

-- La operación y el cambio de estado se confirman juntos o ninguno se confirma.
-- El cliente manda un snapshot calculado con las mismas reglas que las demás operaciones.
CREATE FUNCTION public.gestor_registrar_sms_bpa(p_id uuid, p_revision bigint, p_payload jsonb, p_operacion_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
DECLARE uid uuid := auth.uid(); fila public.gestor_sms_bpa%ROWTYPE; resultado jsonb; op jsonb;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO fila FROM public.gestor_sms_bpa WHERE id=p_id AND user_id=uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'comprobante no encontrado' USING ERRCODE = 'P0002'; END IF;
  IF fila.estado = 'registrado' THEN RETURN jsonb_build_object('ok',false,'error','ya_registrado'); END IF;
  IF p_operacion_id IS NULL OR length(p_operacion_id) NOT BETWEEN 1 AND 100 OR jsonb_typeof(p_payload->'transferencias') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'operación inválida' USING ERRCODE = '22023';
  END IF;
  SELECT value INTO op FROM jsonb_array_elements(p_payload->'transferencias') WHERE value->>'id'=p_operacion_id;
  IF NOT FOUND OR (SELECT count(*) FROM jsonb_array_elements(p_payload->'transferencias') WHERE value->>'id'=p_operacion_id) <> 1
     OR op->>'smsBpaId' IS DISTINCT FROM p_id::text OR (op->>'monto')::numeric IS DISTINCT FROM fila.monto THEN
    RAISE EXCEPTION 'operación no coincide con comprobante' USING ERRCODE = '22023';
  END IF;
  resultado := public.guardar_gestor_snapshot(p_payload,p_revision);
  IF resultado->>'ok' IS DISTINCT FROM 'true' THEN RETURN jsonb_build_object('ok',false,'error','conflicto'); END IF;
  UPDATE public.gestor_sms_bpa SET estado='registrado', operacion_id=p_operacion_id WHERE id=fila.id;
  RETURN resultado;
END;
$$;
REVOKE ALL ON FUNCTION public.gestor_registrar_sms_bpa(uuid,bigint,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestor_registrar_sms_bpa(uuid,bigint,jsonb,text) TO authenticated;
