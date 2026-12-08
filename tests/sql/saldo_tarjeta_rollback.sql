-- Prueba histórica de la migración 007; ejecutar antes de la 008.
BEGIN;
DO $$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); r jsonb; n integer;
BEGIN
 INSERT INTO auth.users(id) VALUES(a),(b);
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 PERFORM set_config('role','authenticated',true);
 r := public.guardar_saldo_tarjeta_manual(100.25,0); IF r->>'ok' <> 'true' OR (r->>'revision')::bigint <> 1 THEN RAISE EXCEPTION 'insert failed'; END IF;
 r := public.guardar_saldo_tarjeta_manual(45,0); IF r->>'error' <> 'conflicto' THEN RAISE EXCEPTION 'stale insert accepted'; END IF;
 r := public.guardar_saldo_tarjeta_manual(45,1); IF r->>'ok' <> 'true' OR (r->>'revision')::bigint <> 2 THEN RAISE EXCEPTION 'update failed'; END IF;
 r := public.guardar_saldo_tarjeta_manual(99,1); IF r->>'error' <> 'conflicto' THEN RAISE EXCEPTION 'stale update accepted'; END IF;
 BEGIN PERFORM public.guardar_saldo_tarjeta_manual(1.234,2); RAISE EXCEPTION 'precision accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.guardar_saldo_tarjeta_manual(10000000000,2); RAISE EXCEPTION 'range accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN UPDATE public.gestor_saldo_tarjeta_manual SET saldo=999 WHERE user_id=a; RAISE EXCEPTION 'direct update accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 SELECT count(*) INTO n FROM public.gestor_saldo_tarjeta_manual WHERE user_id=a; IF n <> 0 THEN RAISE EXCEPTION 'RLS leaked'; END IF;
 r := public.guardar_saldo_tarjeta_manual(-20.10,0); IF r->>'ok' <> 'true' THEN RAISE EXCEPTION 'second account failed'; END IF;
END $$;
ROLLBACK;
