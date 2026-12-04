# Gestor SMS nube: versión de prueba

El código es una **versión de prueba**, aún no auditada ni probada de extremo a extremo con un dispositivo real y una cuenta real. No ejecuta transferencias bancarias. Detecta los formatos BPA conocidos de transferencia y recarga de monedero y envía a una bandeja de Supabase de la misma cuenta de Gestor; en la web la persona revisa y asigna cada movimiento a un cliente. El SMS no acredita recepción del dinero.

## Seguridad y continuidad

- El APK nuevo tiene ID `com.gestorweb.sms.referencias`, distinto de los prototipos `com.gestorweb.sms` y `com.gestorweb.sms.nube`, para poder instalarlos simultáneamente sin borrar su lista. **No desinstalar ni borrar datos de las apps anteriores.** Sus listas locales no se copian automáticamente a la nueva app; importar los SMS originales si siguen disponibles. Como la firma de depuración no es estable, tampoco garantiza actualizaciones de este segundo APK; no es apropiado para producción.
- `RECEIVE_SMS` solo se solicita para SMS nuevos. Se procesan únicamente mensajes de `PAGOXMOVIL` y el patrón BPA de transferencia completada.
- `READ_SMS` es independiente y se solicita solamente al elegir importar SMS anteriores, tras explicar el propósito. El teléfono filtra el remitente y los últimos 30 días. Si no se concede, se pueden pegar SMS individuales en el dispositivo. No se conservan ni transmiten SMS completos ni ordenantes, PIN o códigos de verificación. No garantiza que los registros viejos se recuperen si el SMS ya no está en la bandeja.
- Se guarda en privado, cifrado con Android Keystore: fecha y su procedencia, monto CUP, últimos cuatro dígitos del destino, referencia y estado de envío; en monedero, también el móvil completo y el Id Monedero. Estos campos se sincronizan con la cuenta de Gestor. La app conserva los registros locales tras enviarlos. El acceso y el token de renovación se guardan cifrados; no se almacena la contraseña. `allowBackup=false`: desinstalar borra datos y claves locales.
- La cuenta es la misma elegida por el usuario y tiene acceso completo a Gestor. La sesión queda vinculada al primer usuario para evitar enviar los registros a otra cuenta. No usar contraseñas bancarias ni tarjeta matriz. El cierre de sesión, desvinculación y cambio de cuenta todavía no están implementados; para revocar sesiones puede utilizarse el proveedor de autenticación.
- El envío en segundo plano usa JobScheduler; Android puede retrasarlo o limitarlo. Al abrir la app también se puede usar «Sincronizar ahora». Si un envío falla, permanece pendiente; respuestas repetidas se deduplican por cuenta y referencia. Una referencia igual con datos diferentes no se acepta y no se marca como enviada.
- Se requieren las migraciones `202612030004_sms_bpa.sql` y `202612040005_sms_bpa_monedero.sql`. Las filas están aisladas por usuario mediante RLS. El registro en el snapshot financiero y el cambio de estado se hacen en una transacción con comprobación de revisión. Un posible duplicado manual requiere revisión humana.
- Si hay una captura de pantalla, ocultar montos, referencias y números de tarjetas. El remitente y el formato no verifican la autenticidad ni la acreditación del pago.

## Compilación y pruebas

Requiere JDK 17, Gradle 8.10.2, Android SDK 35 y AGP 8.7.3. Ejecutar `gradle :app:assembleDebug`. La acción de GitHub corre pruebas del analizador y genera un APK de depuración temporal; no constituye una versión de distribución ni sustituye una prueba real de permisos, sincronización y conflictos. La firma de producción debe guardarse fuera del repositorio.

## Prueba controlada

1. Conservar las apps de prueba anteriores y todos los SMS originales; instalar la nueva como app distinta únicamente para pruebas supervisadas.
2. Pulsar «Probar con datos inventados» para validar pantalla y analizador, sin dinero ni SMS. Esta prueba no verifica red ni permisos.
3. Si se acepta, habilitar recepción de SMS nuevos. Para recuperar SMS anteriores de hasta 30 días, pulsar «Importar SMS BPA de los últimos 30 días» y conceder `READ_SMS`; si Android lo deniega, pegar uno por uno los SMS compatibles. Nunca pegar PIN o códigos de acceso. No hacer transferencias solo para probar.
4. Iniciar sesión con la cuenta **de Gestor**, no una contraseña bancaria, y probar «Sincronizar ahora». Conservar ambas aplicaciones y los SMS originales hasta verificar cada movimiento en la nube.
5. En Gestor, Operaciones → «Transferencias BPA pendientes», revisar y asignar cliente. Revisar el saldo antes de confirmar. Comprobar en el banco la acreditación. Al copiar, Gestor produce un resumen interno etiquetado, con referencias disponibles, no un comprobante oficial. El formato de monedero no trae fecha: se indica la de recepción del SMS o la que ingresó el usuario. No enviar capturas con datos privados.
