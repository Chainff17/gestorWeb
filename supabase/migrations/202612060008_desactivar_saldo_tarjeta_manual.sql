-- La calculadora es efímera. Impedir que una versión web anterior siga guardando
-- o leyendo saldos manuales; conservar intacta cualquier fila histórica.
REVOKE SELECT ON public.gestor_saldo_tarjeta_manual FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.guardar_saldo_tarjeta_manual(numeric,bigint) FROM authenticated;
