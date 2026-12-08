-- Saldo bancario introducido manualmente: aislado del snapshot y de saldos de clientes.
CREATE TABLE public.gestor_saldo_tarjeta_manual (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  saldo numeric(12,2) NOT NULL CHECK (saldo BETWEEN -9999999999.99 AND 9999999999.99),
  revision bigint NOT NULL CHECK (revision > 0),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gestor_saldo_tarjeta_manual ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_saldo_tarjeta_manual FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gestor_saldo_tarjeta_manual TO authenticated;
CREATE POLICY "Leer saldo manual propio" ON public.gestor_saldo_tarjeta_manual FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- CAS evita reemplazar silenciosamente un dato editado desde otro dispositivo.
CREATE FUNCTION public.guardar_saldo_tarjeta_manual(p_saldo numeric, p_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, auth AS $$
DECLARE uid uuid := auth.uid(); fila public.gestor_saldo_tarjeta_manual%ROWTYPE;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501'; END IF;
  IF p_saldo IS NULL OR NOT (p_saldo BETWEEN -9999999999.99 AND 9999999999.99)
      OR p_saldo <> round(p_saldo,2) OR p_revision IS NULL OR p_revision < 0 THEN
    RAISE EXCEPTION 'invalid balance or revision' USING ERRCODE = '22023';
  END IF;
  IF p_revision = 0 THEN
    INSERT INTO public.gestor_saldo_tarjeta_manual(user_id,saldo,revision)
      VALUES(uid,p_saldo,1) ON CONFLICT (user_id) DO NOTHING RETURNING * INTO fila;
  ELSE
    UPDATE public.gestor_saldo_tarjeta_manual SET saldo=p_saldo,revision=revision+1,actualizado_en=now()
      WHERE user_id=uid AND revision=p_revision RETURNING * INTO fila;
  END IF;
  IF fila.user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'error','conflicto'); END IF;
  RETURN jsonb_build_object('ok',true,'saldo',fila.saldo,'revision',fila.revision,'actualizado_en',fila.actualizado_en);
END;
$$;
REVOKE ALL ON FUNCTION public.guardar_saldo_tarjeta_manual(numeric,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_saldo_tarjeta_manual(numeric,bigint) TO authenticated;
