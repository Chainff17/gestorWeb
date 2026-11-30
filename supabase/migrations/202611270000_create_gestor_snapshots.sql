-- Esquema inicial del gestor. El cliente solo puede leer su propia copia;
-- toda escritura financiera pasa por la función CAS de la migración siguiente.
CREATE TABLE public.gestor_snapshots (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gestor_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gestor_snapshots TO authenticated;
CREATE POLICY "Leer snapshot propio" ON public.gestor_snapshots FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE FUNCTION public.gestor_snapshot_actualizado() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
CREATE TRIGGER gestor_snapshots_touch BEFORE UPDATE ON public.gestor_snapshots
FOR EACH ROW EXECUTE FUNCTION public.gestor_snapshot_actualizado();
ALTER PUBLICATION supabase_realtime ADD TABLE public.gestor_snapshots;
