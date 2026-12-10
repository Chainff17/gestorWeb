-- Portal de clientes: los clientes solo consultan una proyección filtrada del snapshot.
-- Las cuentas de cliente se crean por una función de servidor, nunca desde el navegador con una clave privilegiada.
-- El alta privilegiada queda cerrada hasta habilitar explícitamente a una cuenta gestora.
-- Ningún usuario puede habilitarse a sí mismo desde el navegador.
CREATE TABLE public.gestor_administradores_portal (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  habilitado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gestor_administradores_portal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_administradores_portal FROM PUBLIC,anon,authenticated;

CREATE TABLE public.gestor_accesos_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  propietario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cliente_id text NOT NULL CHECK (length(cliente_id) BETWEEN 1 AND 120),
  usuario_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  estado text NOT NULL DEFAULT 'reservado' CHECK (estado IN ('reservado','pendiente','activo','revocado','cancelado')),
  clave_inicial_hash text,
  ver_saldo boolean NOT NULL DEFAULT false,
  ver_recientes boolean NOT NULL DEFAULT false,
  ver_historial boolean NOT NULL DEFAULT false,
  version_permisos bigint NOT NULL DEFAULT 0 CHECK (version_permisos >= 0),
  CHECK (usuario_id IS NULL OR propietario_id <> usuario_id),
  CHECK ((estado = 'reservado' AND usuario_id IS NULL AND clave_inicial_hash IS NULL) OR
         (estado IN ('pendiente','activo','revocado') AND usuario_id IS NOT NULL AND clave_inicial_hash IS NOT NULL) OR
         (estado = 'cancelado' AND usuario_id IS NULL AND clave_inicial_hash IS NULL))
);
CREATE UNIQUE INDEX gestor_acceso_unico_activo ON public.gestor_accesos_cliente(propietario_id,cliente_id)
 WHERE estado IN ('reservado','pendiente','activo');
ALTER TABLE public.gestor_accesos_cliente ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestor_accesos_cliente FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.gestor_puede_administrar_portal() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=auth.uid());
$$;
REVOKE ALL ON FUNCTION public.gestor_puede_administrar_portal() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_puede_administrar_portal() TO authenticated;

-- Una cuenta creada para un cliente no puede convertirse en administradora de Gestor,
-- ni mientras se completa su vínculo. app_metadata solo lo controla el servidor.
CREATE FUNCTION public.gestor_es_cuenta_cliente(p_usuario uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT EXISTS (SELECT 1 FROM auth.users WHERE id=p_usuario AND raw_app_meta_data->>'gestor_cliente'='true')
     OR EXISTS (SELECT 1 FROM public.gestor_accesos_cliente WHERE usuario_id=p_usuario);
$$;
REVOKE ALL ON FUNCTION public.gestor_es_cuenta_cliente(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.gestor_bloquear_escritura_cliente() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND public.gestor_es_cuenta_cliente(auth.uid()) THEN
   RAISE EXCEPTION 'cuenta de consulta: escritura no autorizada' USING ERRCODE='42501';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.gestor_bloquear_escritura_cliente() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER gestor_solo_lectura_snapshot BEFORE INSERT OR UPDATE OR DELETE ON public.gestor_snapshots
 FOR EACH ROW EXECUTE FUNCTION public.gestor_bloquear_escritura_cliente();
CREATE TRIGGER gestor_solo_lectura_sms BEFORE INSERT OR UPDATE OR DELETE ON public.gestor_sms_bpa
 FOR EACH ROW EXECUTE FUNCTION public.gestor_bloquear_escritura_cliente();
CREATE TRIGGER gestor_solo_lectura_preferencias BEFORE INSERT OR UPDATE OR DELETE ON public.gestor_preferencias
 FOR EACH ROW EXECUTE FUNCTION public.gestor_bloquear_escritura_cliente();

-- Reserva por el propietario autenticado. El id de ficha debe existir en su snapshot
-- confirmado; limita reservas y deja expirar intentos que no se completaron.
CREATE FUNCTION public.gestor_reservar_acceso_cliente(p_cliente_id text,p_revision bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE u uuid:=auth.uid(); v_id uuid;
BEGIN
 IF u IS NULL OR public.gestor_es_cuenta_cliente(u) OR NOT EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=u) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 IF p_cliente_id IS NULL OR length(p_cliente_id) NOT BETWEEN 1 AND 120 OR NOT EXISTS (
   SELECT 1 FROM public.gestor_snapshots s CROSS JOIN LATERAL jsonb_array_elements(s.payload->'clientes') c
   WHERE s.user_id=u AND s.revision=p_revision AND c->>'id'=p_cliente_id AND COALESCE((c->>'archivado')::boolean,false)=false
     AND (SELECT count(*) FROM jsonb_array_elements(s.payload->'clientes') cc WHERE cc->>'id'=p_cliente_id)=1
 ) THEN RAISE EXCEPTION 'ficha no disponible' USING ERRCODE='22023'; END IF;
 UPDATE public.gestor_accesos_cliente SET estado='cancelado' WHERE propietario_id=u AND cliente_id=p_cliente_id AND estado='reservado' AND creado_en < now()-interval '10 minutes';
 IF (SELECT count(*) FROM public.gestor_accesos_cliente WHERE propietario_id=u AND creado_en > now()-interval '1 day') >= 25 THEN
   RAISE EXCEPTION 'límite diario de creación alcanzado' USING ERRCODE='54000';
 END IF;
 INSERT INTO public.gestor_accesos_cliente(propietario_id,cliente_id) VALUES(u,p_cliente_id) RETURNING id INTO v_id;
 RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.gestor_reservar_acceso_cliente(text,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_reservar_acceso_cliente(text,bigint) TO authenticated;

-- Solo el servidor privilegiado puede terminar o cancelar una reserva.
CREATE FUNCTION public.gestor_completar_acceso_cliente(p_id uuid,p_propietario uuid,p_usuario uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE h text;
BEGIN
 SELECT encrypted_password INTO h FROM auth.users WHERE id=p_usuario AND raw_app_meta_data->>'gestor_cliente'='true';
 IF h IS NULL OR p_usuario=p_propietario THEN RAISE EXCEPTION 'usuario no válido' USING ERRCODE='22023'; END IF;
 UPDATE public.gestor_accesos_cliente SET usuario_id=p_usuario,clave_inicial_hash=h,estado='pendiente'
 WHERE id=p_id AND propietario_id=p_propietario AND estado='reservado' AND creado_en>now()-interval '10 minutes'
 AND EXISTS (SELECT 1 FROM public.gestor_snapshots s CROSS JOIN LATERAL jsonb_array_elements(s.payload->'clientes') c
             WHERE s.user_id=p_propietario AND c->>'id'=gestor_accesos_cliente.cliente_id AND COALESCE((c->>'archivado')::boolean,false)=false
             AND (SELECT count(*) FROM jsonb_array_elements(s.payload->'clientes') cc WHERE cc->>'id'=gestor_accesos_cliente.cliente_id)=1);
 IF NOT FOUND THEN RAISE EXCEPTION 'reserva no válida' USING ERRCODE='22023'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.gestor_completar_acceso_cliente(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_completar_acceso_cliente(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.gestor_cancelar_reserva_cliente(p_id uuid,p_propietario uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 UPDATE public.gestor_accesos_cliente SET estado='cancelado' WHERE id=p_id AND propietario_id=p_propietario AND estado='reservado';
$$;
REVOKE ALL ON FUNCTION public.gestor_cancelar_reserva_cliente(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_cancelar_reserva_cliente(uuid,uuid) TO service_role;

CREATE FUNCTION public.gestor_listar_accesos_cliente() RETURNS TABLE(cliente_id text,estado text,creado_en timestamptz,ver_saldo boolean,ver_recientes boolean,ver_historial boolean,version_permisos bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT a.cliente_id,a.estado,a.creado_en,a.ver_saldo,a.ver_recientes,a.ver_historial,a.version_permisos FROM public.gestor_accesos_cliente a
 WHERE a.propietario_id=auth.uid() AND a.estado IN ('reservado','pendiente','activo','revocado') AND NOT public.gestor_es_cuenta_cliente(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.gestor_listar_accesos_cliente() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_listar_accesos_cliente() TO authenticated;
-- Los permisos se administran por ficha, nunca por el cliente ni desde la vista.
-- Una cuenta nueva no tiene datos habilitados hasta que el gestor los guarde.
CREATE FUNCTION public.gestor_permisos_cliente(p_cliente_id text,p_ver_saldo boolean,p_ver_recientes boolean,p_ver_historial boolean,p_version bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 IF auth.uid() IS NULL OR public.gestor_es_cuenta_cliente(auth.uid()) OR NOT EXISTS (SELECT 1 FROM public.gestor_administradores_portal WHERE usuario_id=auth.uid()) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 IF p_ver_saldo IS NULL OR p_ver_recientes IS NULL OR p_ver_historial IS NULL OR p_version IS NULL OR p_version<0 THEN RAISE EXCEPTION 'permisos inválidos' USING ERRCODE='22023'; END IF;
 UPDATE public.gestor_accesos_cliente SET ver_saldo=p_ver_saldo,ver_recientes=p_ver_recientes,ver_historial=p_ver_historial,version_permisos=version_permisos+1
 WHERE propietario_id=auth.uid() AND cliente_id=p_cliente_id AND version_permisos=p_version AND estado IN ('pendiente','activo');
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.gestor_permisos_cliente(text,boolean,boolean,boolean,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_permisos_cliente(text,boolean,boolean,boolean,bigint) TO authenticated;
CREATE FUNCTION public.gestor_revocar_acceso_cliente(p_cliente_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 IF auth.uid() IS NULL OR public.gestor_es_cuenta_cliente(auth.uid()) THEN RAISE EXCEPTION 'no autorizado' USING ERRCODE='42501'; END IF;
 UPDATE public.gestor_accesos_cliente SET estado='revocado' WHERE propietario_id=auth.uid() AND cliente_id=p_cliente_id AND estado IN ('pendiente','activo');
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.gestor_revocar_acceso_cliente(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_revocar_acceso_cliente(text) TO authenticated;

CREATE FUNCTION public.gestor_estado_cuenta_cliente() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT CASE WHEN auth.uid() IS NULL THEN 'sin_sesion'
  WHEN NOT public.gestor_es_cuenta_cliente(auth.uid()) THEN 'no_cliente'
  ELSE COALESCE((SELECT estado FROM public.gestor_accesos_cliente WHERE usuario_id=auth.uid()),'no_disponible') END;
$$;
REVOKE ALL ON FUNCTION public.gestor_estado_cuenta_cliente() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestor_estado_cuenta_cliente() TO authenticated;

-- Solo el servicio de activación recibe el hash inicial: nunca vuelve al navegador.
CREATE FUNCTION public.gestor_hash_inicial_cliente(p_usuario uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT clave_inicial_hash FROM public.gestor_accesos_cliente WHERE usuario_id=p_usuario AND estado='pendiente';
$$;
REVOKE ALL ON FUNCTION public.gestor_hash_inicial_cliente(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_hash_inicial_cliente(uuid) TO service_role;

-- El hash actual se limita al servicio y permite validar el estado tras actualizar Auth.
CREATE FUNCTION public.gestor_hash_actual_cliente(p_usuario uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT u.encrypted_password FROM public.gestor_accesos_cliente a JOIN auth.users u ON u.id=a.usuario_id
 WHERE a.usuario_id=p_usuario AND a.estado='pendiente';
$$;
REVOKE ALL ON FUNCTION public.gestor_hash_actual_cliente(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_hash_actual_cliente(uuid) TO service_role;

-- Activación exclusiva del servicio, solo para el mismo hash inicial que examinó.
CREATE FUNCTION public.gestor_activar_cuenta_cliente(p_usuario uuid,p_hash_inicial text,p_hash_actual text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 UPDATE public.gestor_accesos_cliente a SET estado='activo'
 WHERE a.usuario_id=p_usuario AND a.estado='pendiente' AND a.clave_inicial_hash=p_hash_inicial
 AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id=p_usuario AND u.encrypted_password IS NOT NULL AND u.encrypted_password IS DISTINCT FROM a.clave_inicial_hash AND u.encrypted_password=p_hash_actual);
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.gestor_activar_cuenta_cliente(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_activar_cuenta_cliente(uuid,text,text) TO service_role;

-- No se devuelve el snapshot completo ni notas, SMS, referencias, destinos u otros clientes.
CREATE FUNCTION public.gestor_portal_cliente() RETURNS jsonb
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
   jsonb_build_object('tipo','recibo','fecha',v->'fecha','monto',v->'monto','neto',v->'neto') obj
  FROM jsonb_array_elements(COALESCE(snap->'recibos','[]'::jsonb)) v WHERE v->>'clienteId'=a.cliente_id
  UNION ALL
  SELECT CASE WHEN (v->>'fecha') ~ '^[0-9]{1,16}$' THEN (v->>'fecha')::bigint ELSE NULL END,
   jsonb_build_object('tipo','transferencia','fecha',v->'fecha','monto',v->'monto')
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
