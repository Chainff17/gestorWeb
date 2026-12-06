"""Comprueba aislamiento y configuración, no sustituye prueba en Android."""
from pathlib import Path
from xml.etree import ElementTree as ET
import re
root = Path(__file__).resolve().parents[2]
ns = '{http://schemas.android.com/apk/res/android}'
manifest = ET.parse(root / 'android-unificado/app/src/main/AndroidManifest.xml').getroot()
app = manifest.find('application')
assert app.get(ns+'allowBackup') == 'false'
assert app.get(ns+'usesCleartextTraffic') == 'false'
permissions = {e.get(ns+'name') for e in manifest.findall('uses-permission')}
assert permissions == {'android.permission.RECEIVE_SMS', 'android.permission.READ_SMS', 'android.permission.INTERNET', 'android.permission.RECEIVE_BOOT_COMPLETED'}
components = {e.get(ns+'name'): e for e in app if e.tag in ('receiver', 'service', 'activity')}
assert components['.GestorActivity'].get(ns+'exported') == 'true'
assert components['.MainActivity'].get(ns+'exported') == 'false'
assert components['.SmsReceiver'].get(ns+'permission') == 'android.permission.BROADCAST_SMS'
assert components['.TrabajoSync'].get(ns+'permission') == 'android.permission.BIND_JOB_SERVICE'
assert components['.Reinicio'].get(ns+'exported') == 'false'
gradle = (root/'android-unificado/app/build.gradle').read_text()
assert re.search(r"applicationId\s+'com\.gestorweb\.unificado\.prueba'", gradle)
assert '../../android-sms/app/src/main/java' in gradle
web = (root/'android-unificado/app/src/main/java/com/gestorweb/sms/GestorActivity.java').read_text()
assert 'addJavascriptInterface' not in web
for setting in ('setAllowFileAccess(false)', 'setAllowContentAccess(false)', 'MIXED_CONTENT_NEVER_ALLOW', 'onJsConfirm', 'result.cancel()', 'SitioSeguro.esGestor(url)'):
    assert setting in web
print('OK: configuración independiente, permisos, confirmaciones y límites del contenedor')
