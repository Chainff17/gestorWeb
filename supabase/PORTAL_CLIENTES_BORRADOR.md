# Portal de clientes: despliegue y límites

La migración `portal_clientes_solo_lectura` y las dos funciones Edge se aplicaron al proyecto Gestor por decisión del propietario. Los permisos por cliente empiezan desactivados. **El alta y la activación no se han probado de punta a punta con Supabase Auth real**, ni se han creado cuentas de clientes de prueba en producción. La publicación web debe confirmarse por separado.

## Objetivo y diseño

- Desde el menú de perfil o Mi cuenta, el gestor puede abrir la lista de clientes y pulsar «Acceso» para gestionar permisos. El gestor habilitado selecciona una ficha activa y sincronizada, indica un correo y una contraseña temporal y confirma manualmente la identidad del destinatario. La función de servidor crea una cuenta separada; no expone la clave de servicio al navegador ni envía contraseñas por correo.
- La base bloquea las cuentas identificadas como cliente para la escritura de snapshots, SMS y preferencias. Por defecto no se habilita ninguna sección. El gestor puede permitir por separado el saldo, hasta las 3 operaciones más recientes y/o el historial completo (que también incluye las recientes). La proyección aplica los permisos en la base y devuelve solo los campos autorizados de la ficha; para las operaciones autorizadas incluye importe, fecha y detalles disponibles; muestra el destino solo con sus últimos cuatro dígitos y el saldo histórico únicamente si se autorizó el saldo. No devuelve el snapshot, otras fichas, notas privadas, SMS ni destinos completos.
- Antes de habilitar la consulta el servicio exige la contraseña actual, compara la nueva contra el hash inicial y comprueba el hash actual antes de activar. Se exige un mínimo de 12 caracteres y un máximo de 72 bytes UTF-8 para contraseñas temporales y nuevas, por el límite de bcrypt. Los controles visibles no sustituyen las restricciones del servidor.
- La tabla de administradores del portal empieza vacía y no se puede modificar desde cuentas normales. Debe habilitarse explícitamente únicamente la cuenta gestora correcta mediante un proceso administrativo seguro; no habilitar automáticamente a todos los usuarios.
- El portal ofrece filtros por fecha y tipo y genera PDF localmente con los movimientos autorizados; son documentos informativos, no bancarios. La fecha de sincronización corresponde al snapshot del gestor, no a la acreditación de una transferencia.
- El gestor puede abrir una vista previa con la misma proyección de servidor que recibirá el cliente, usando permisos guardados y datos sincronizados. La cuenta pendiente debe activarse antes de que el cliente vea datos; la vista previa no inicia sesión como cliente.
- La búsqueda y los totales brutos se calculan solo con movimientos autorizados y filtrados; con permiso de recientes se limitan a las últimas tres operaciones. El aviso de antigüedad aparece después de 24 horas sin sincronización o si la fecha es inválida.
- Desde «Mi cuenta → Contacto para clientes» el gestor puede configurar voluntariamente WhatsApp y/o correo. Ningún medio se publica hasta que lo guarde; el cliente solo recibe el contacto de su gestor.
- Cambiar permisos o revocar el acceso afecta las consultas nuevas; el cliente puede conservar lo que ya vio y la pantalla se actualiza periódicamente, no instantáneamente. Las cuentas existentes, SMS, instantáneas y copias no se borran ni se migran. El portal solo muestra datos que el gestor ya haya registrado y sincronizado; un SMS sin asignar no se puede atribuir a un cliente.

## Limitaciones y trabajo pendiente

1. Completar una revisión independiente de las funciones `SECURITY DEFINER`, permisos, concurrencia, cuotas y la creación privilegiada en Auth. El correo se marca confirmado porque el administrador entrega credenciales en persona; esto **no demuestra** que el usuario controle dicho correo. Acordar y verificar un procedimiento de identidad y entrega seguro.
2. Implementar y probar una recuperación segura y la reactivación o sustitución de una cuenta revocada, incluidas las situaciones de fallo parcial que dejen un usuario sin vincular. No intentar crear otro usuario con el mismo correo a ciegas.
3. El flujo solicitado es el alta por el gestor, no el registro autónomo del cliente. SMTP propio no está configurado; no prometer recuperación por correo ni asociar una cuenta preexistente sin verificar identidad y consentimiento.
4. Auditar y probar con Auth real el formato de hashes bcrypt, el límite de bytes, solicitudes concurrentes de cambio de clave y recuperación tras un fallo parcial. La activación compara la contraseña nueva con el hash temporal y el hash actual, pero mocks y PGlite no prueban el comportamiento real de Auth. Verificar también límites de intentos en el proveedor y en las funciones.
5. Probar en un proyecto/entorno Supabase aislado las APIs Auth y Edge reales, el alta, primer acceso, cambio de clave, caducidad de sesión, aislamiento, revocación, acceso concurrente y fallos de red. PGlite y los mocks locales no sustituyen esa prueba. No hay validación en teléfonos reales.
6. Preparar y ensayar un plan de reversión que no borre usuarios ni datos, y confirmar respaldos antes de cambios adicionales. Para deshabilitar nuevas altas, retirar la autorización de la cuenta gestora; eso no revoca automáticamente los accesos de clientes ya existentes.

## Pruebas locales

`npm test` incluye pruebas sintéticas PGlite, de la función con mocks y de las vistas. Para Chromium: `npm run test:mobile` y `npm run test:portal-browser` con `CHROMIUM_PATH` configurado. No usan datos reales.
