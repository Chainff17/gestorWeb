# Configuración del proyecto Gestor

El proyecto `kpppgkamkglfmjshpnwv` es distinto al anterior. Las cuentas, contraseñas, datos y copias de la nube anterior no se migran automáticamente. No se deben borrar los datos del navegador anterior.

En el panel de Supabase, en **Authentication → URL Configuration**, configurar:

- **Site URL:** `https://chainff17.github.io/gestorWeb/`
- **Redirect URLs:** `https://chainff17.github.io/gestorWeb/` y `https://chainff17.github.io/gestorWeb/index.html`

La confirmación por correo permanece activa. El proveedor de correo predeterminado puede tener restricciones de destinatarios y límite de envíos; para otros destinatarios puede ser necesario configurar SMTP en el panel, sin poner contraseñas ni claves privadas en el código.

La plantilla predeterminada de recuperación envía un enlace; la interfaz también acepta código si la plantilla de correo se configura para incluirlo. No cambiar la configuración de otros proveedores de acceso para configurar las URLs.

Después de publicar la app, crear una cuenta nueva y confirmar su email. En el **mismo navegador o instalación** donde se usaba la app anterior, «Respaldo y datos → Revisar copias anteriores de este dispositivo» permite descargar y revisar copias locales sin importarlas automáticamente. Las copias pueden estar desactualizadas o pertenecer a otra cuenta; su propietario no se puede verificar. Restaurar requiere confirmación, reemplaza los datos de la cuenta actual y no elimina la copia local original.
