# Gestor SMS: prototipo Android

**Estado: desarrollo; instalar solo para una prueba supervisada, no usar para controlar dinero todavía.** Esta primera etapa NO inicia sesión, NO envía nada a Supabase, NO sincroniza con Gestor, NO asigna clientes, NO registra movimientos y NO realiza transferencias bancarias. La sincronización, revisión por cliente, manejo de duplicados entre dispositivos y la prueba completa en un teléfono real siguen pendientes.

El prototipo para Android 13+ pide de forma explícita `RECEIVE_SMS`. Solo procesa SMS nuevos cuyo remitente sea `PAGOXMOVIL` y que coincidan con el formato BPA de transferencia completada. Guarda en el almacenamiento privado una lista cifrada con Android Keystore: fecha, importe CUP, últimos cuatro del beneficiario e identificador de operación; no conserva el cuerpo del SMS ni la cuenta del ordenante. No pide `READ_SMS` ni accede a mensajes anteriores. El filtrado por remitente y texto **no verifica la autenticidad** del SMS ni la acreditación al beneficiario. Los mensajes no reconocidos permanecen en la aplicación de SMS, sin entrar en la lista. No se deben enviar PIN, matrices o códigos de verificación.

La lista se puede borrar de forma explícita y no se restaurará al desinstalar: `allowBackup=false`, sin nube. Aún no se han comprobado los permisos restringidos, entrega en segundo plano, almacenamiento cifrado ni diferentes dispositivos en Android real. La identificación de duplicados locales solo omite registros idénticos; no elimina registros con referencia coincidente y datos diferentes.

## Comprobaciones

Se requiere JDK 17, Gradle 8.10.2, Android SDK 35 y Android Gradle Plugin 8.7.3. Desde esta carpeta, `gradle :app:assembleDebug` compila una versión de desarrollo, que **no es una versión de distribución**. La acción de GitHub compila y prueba el analizador con datos sintéticos y conserva temporalmente un APK de depuración como artefacto para una prueba interna. La firma de depuración no es estable para actualizaciones y no debe usarse para distribución. El APK de producción deberá firmarse y verificarse mediante un proceso seguro, tras una prueba en dispositivo y revisión de seguridad.

## Prueba supervisada en Android

1. Instalar únicamente el APK de depuración proporcionado para esta prueba. Es un prototipo no auditado; nunca introducir contraseñas ni PIN.
2. Abrir la app y pulsar «Probar con datos inventados». El resultado no se guarda ni envía; esto solo prueba el analizador y la pantalla, no la recepción de SMS.
3. Solo si se acepta el acceso, pulsar «Habilitar recepción de SMS» y aceptar el permiso. Si Android bloquea la instalación o el permiso, no eludir las protecciones: informar del mensaje mostrado.
4. Esperar un SMS BPA compatible de una operación legítima que ya se iba a realizar. No hace falta transferir dinero únicamente para probar. La app no lee mensajes recibidos antes de conceder el permiso.
5. Abrir la app y pulsar «Actualizar lista». Comparar fecha, monto y últimos cuatro dígitos con el SMS, sin compartir mensajes o datos sensibles. Los registros siguen únicamente en el teléfono y no confirman que el dinero llegó al destinatario.
6. Para borrar los datos de prueba, usar «Borrar lista local de prueba» o desinstalar. Los SMS originales no se borran. No compartir capturas con datos bancarios sin ocultarlos.
