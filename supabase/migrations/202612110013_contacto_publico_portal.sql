-- El contacto que el gestor publica también está disponible antes de iniciar sesión.
-- Sin identificador en el enlace, no se elige un gestor arbitrario si hay varios.
CREATE FUNCTION public.gestor_contacto_publico_portal() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT COALESCE((
   SELECT jsonb_build_object('whatsapp',c.whatsapp,'correo',c.correo)
   FROM public.gestor_administradores_portal a
   JOIN public.gestor_contactos_portal c ON c.propietario_id=a.usuario_id
   WHERE (SELECT count(*) FROM public.gestor_administradores_portal)=1
 ),jsonb_build_object('whatsapp',NULL,'correo',NULL));
$$;
REVOKE ALL ON FUNCTION public.gestor_contacto_publico_portal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestor_contacto_publico_portal() TO anon,authenticated;
