package com.gestorweb.sms;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.database.Cursor;
import android.provider.Telephony;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.EditText;
import android.text.InputType;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private TextView estado, lista, diagnostico;
    private TextView resultadoImportacion;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        int pad = (int)(18 * getResources().getDisplayMetrics().density);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(pad,pad,pad,pad);
        ScrollView scroll = new ScrollView(this); scroll.addView(root); setContentView(scroll);
        TextView titulo = new TextView(this); titulo.setText("Gestor SMS mejorado · prueba"); titulo.setTextSize(24); titulo.setTextColor(Color.rgb(0,100,72)); root.addView(titulo);
        TextView info = new TextView(this);
        info.setText("Esta app de prueba tiene una lista independiente de las versiones anteriores; no borres ni desinstales esas apps. Puede enviar los comprobantes a tu cuenta de Gestor cuando tenga internet. Con tu permiso, revisa SMS nuevos de PAGOXMOVIL y guarda solo comprobantes BPA compatibles. Solo consulta SMS anteriores si usás la opción de importarlos y autorizás el permiso adicional. Puede guardar y enviar el texto completo de comprobantes compatibles, incluidos saldo y datos bancarios, a la cuenta de Gestor. Solo se guarda el original si todas sus líneas tienen un formato conocido; de lo contrario, solo se conservan los datos reconocidos. No pegues PIN ni códigos de acceso.\n\nUn SMS no demuestra que el dinero llegó al destinatario. Verificá en el banco. El teléfono debe permanecer encendido.");
        info.setTextSize(16); info.setPadding(0,pad,0,pad); root.addView(info);
        estado = new TextView(this); estado.setTextSize(16); root.addView(estado);
        diagnostico = new TextView(this); diagnostico.setTextSize(16); root.addView(diagnostico);
        Button permiso = new Button(this); permiso.setText("Habilitar recepción de SMS");
        permiso.setOnClickListener(v -> {
            if (checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED) { actualizar(); return; }
            new AlertDialog.Builder(this).setTitle("Permiso para recibir SMS")
                .setMessage("Android permitirá recibir mensajes nuevos. Los comprobantes compatibles pueden guardarse completos y enviarse a la cuenta de Gestor, incluyendo saldo y datos bancarios. Las líneas desconocidas impiden guardar el texto completo. No pegues claves ni códigos. Podés quitar el permiso en Ajustes.")
                .setNegativeButton("Cancelar", null).setPositiveButton("Continuar", (dialog, which) -> requestPermissions(new String[]{Manifest.permission.RECEIVE_SMS}, 41)).show();
        }); root.addView(permiso);
        Button prueba = new Button(this); prueba.setText("Probar con datos inventados");
        prueba.setOnClickListener(v -> {
            String ejemplo = "Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nMonto: 50.25 CUP\nNro. Transaccion: PRUEBA123";
            try {
                BpaParser.Movimiento m = BpaParser.parse(ejemplo);
                new AlertDialog.Builder(this).setTitle("Prueba con datos inventados")
                    .setMessage("Analizador: correcto. Ejemplo: " + m.importe + " CUP · " + m.fecha + ". No es una operación real y no se guardó ni envió nada. Esto no prueba la recepción de SMS.")
                    .setPositiveButton("Entendido", null).show();
            } catch (IllegalArgumentException error) {
                new AlertDialog.Builder(this).setTitle("Prueba fallida").setMessage("No se pudo interpretar el ejemplo. No se guardó nada.").setPositiveButton("Cerrar", null).show();
            }
        }); root.addView(prueba);
        resultadoImportacion = new TextView(this); resultadoImportacion.setTextSize(16); root.addView(resultadoImportacion);
        Button anteriores = new Button(this); anteriores.setText("Importar SMS BPA de los últimos 30 días");
        anteriores.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Revisar SMS anteriores")
            .setMessage("Solo con tu permiso se consultará la bandeja SMS de este teléfono, filtrando por PAGOXMOVIL de los últimos 30 días. Los comprobantes compatibles pueden guardarse y enviarse completos, incluyendo saldo y datos bancarios. Los SMS originales no se modificarán. Después podrás retirar el permiso en Ajustes.")
            .setNegativeButton("Cancelar", null).setPositiveButton("Continuar", (dialog, which) -> {
                if(checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED) importarAnteriores();
                else requestPermissions(new String[]{Manifest.permission.READ_SMS}, 42);
            }).show()); root.addView(anteriores);
        EditText smsManual = new EditText(this); smsManual.setHint("Pegar SMS BPA si no se pudo importar"); smsManual.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE); root.addView(smsManual);
        EditText fechaManual = new EditText(this); fechaManual.setHint("Fecha del SMS pegado para monedero: AAAA-MM-DD"); root.addView(fechaManual);
        Button importarUno = new Button(this); importarUno.setText("Revisar SMS pegado");
        importarUno.setOnClickListener(v -> {
            String texto=smsManual.getText().toString(); smsManual.setText("");
            try { java.time.LocalDate fecha = fechaManual.getText().toString().trim().isEmpty() ? null : java.time.LocalDate.parse(fechaManual.getText().toString().trim());
                boolean nuevo=RegistroSeguro.agregar(this, BpaParser.parse(texto,fecha,"usuario"), BpaParser.originalSeguro(texto)); TrabajoSync.programar(this); actualizar();
                resultadoImportacion.setText(nuevo ? (BpaParser.originalSeguro(texto) == null ? "Comprobante reconocido, pero su texto completo no se guardó por contener líneas no verificadas." : "Comprobante reconocido con texto completo. Se enviará al conectar la cuenta.") : "Ese comprobante idéntico ya está en la lista local.");
            } catch(IllegalArgumentException | java.time.DateTimeException e) { resultadoImportacion.setText("Formato o fecha inválidos. Para monedero indicá la fecha del SMS. No se guardó el mensaje."); }
            catch(Exception e) { resultadoImportacion.setText("No se pudo guardar el comprobante. Conservá el SMS original."); }
        }); root.addView(importarUno);
        TextView avisoCuenta = new TextView(this); avisoCuenta.setText("Conectá la misma cuenta que usás en Gestor. Esta cuenta da acceso a todos sus datos. Nunca ingreses un PIN bancario."); avisoCuenta.setTextSize(16); root.addView(avisoCuenta);
        EditText correo = new EditText(this); correo.setHint("Correo de Gestor"); correo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); root.addView(correo);
        EditText contrasena = new EditText(this); contrasena.setHint("Contraseña de Gestor (no bancaria)"); contrasena.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD); root.addView(contrasena);
        TextView resultadoNube = new TextView(this); resultadoNube.setTextSize(16); root.addView(resultadoNube);
        Button conectar = new Button(this); conectar.setText("Conectar cuenta de Gestor");
        conectar.setOnClickListener(v -> {
            String email=correo.getText().toString().trim(), password=contrasena.getText().toString();
            if(email.isEmpty() || password.isEmpty()) { resultadoNube.setText("Ingresá el correo y la contraseña de Gestor."); return; }
            conectar.setEnabled(false); resultadoNube.setText("Conectando…"); contrasena.setText("");
            new Thread(() -> { try { Nube.ingresar(getApplicationContext(),email,password); TrabajoSync.programar(getApplicationContext());
                runOnUiThread(() -> { resultadoNube.setText("Cuenta conectada. Los comprobantes se enviarán al tener internet."); conectar.setEnabled(true); });
            } catch (Exception e) { runOnUiThread(() -> { resultadoNube.setText("No se pudo conectar. Revisá la cuenta, la conexión o si hay otra cuenta vinculada."); conectar.setEnabled(true); }); } }).start();
        }); root.addView(conectar);
        Button enviar = new Button(this); enviar.setText("Sincronizar ahora");
        enviar.setOnClickListener(v -> { enviar.setEnabled(false); resultadoNube.setText("Sincronizando…");
            new Thread(() -> { try { int n=Nube.sincronizar(getApplicationContext());
                runOnUiThread(() -> { resultadoNube.setText("Sincronización completada: " + n + " comprobantes enviados. La lista local se conserva."); enviar.setEnabled(true); });
            } catch(Exception e) { TrabajoSync.programar(getApplicationContext()); runOnUiThread(() -> { resultadoNube.setText("No se completó el envío. La lista se conserva; revisá la conexión, tu sesión o si existe una referencia duplicada con datos distintos."); enviar.setEnabled(true); }); } }).start();
        }); root.addView(enviar);
        Button actualizar = new Button(this); actualizar.setText("Actualizar lista"); actualizar.setOnClickListener(v -> actualizar()); root.addView(actualizar);
        lista = new TextView(this); lista.setTextSize(16); lista.setPadding(0,pad,0,pad); lista.setGravity(Gravity.START); root.addView(lista);
        Button borrar = new Button(this); borrar.setText("Borrar lista local de prueba");
        borrar.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Borrar lista local")
            .setMessage("Se eliminarán los datos guardados por esta app. No se borrarán los SMS originales. Si no sincronizaste los comprobantes, se perderán los datos locales de esta aplicación.")
            .setNegativeButton("Cancelar", null).setPositiveButton("Borrar", (dialog, which) -> {
                try { RegistroSeguro.borrar(this); actualizar(); } catch (Exception e) { lista.setText("No se pudo borrar la lista local."); }
            }).show()); root.addView(borrar);
    }
    @Override protected void onResume() { super.onResume(); if (lista != null) actualizar(); }
    private void actualizar() {
        estado.setText(checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
                ? "Recepción de SMS: habilitada" : "Recepción de SMS: desactivada");
        diagnostico.setText("Diagnóstico de recepción: " + Diagnostico.recepcion(this));
        try {
            JSONArray datos = RegistroSeguro.leer(this);
            if (datos.length() == 0) { lista.setText("Sin comprobantes nuevos compatibles."); return; }
            StringBuilder texto = new StringBuilder("Pendientes solo en este teléfono:\n\n");
            for (int i=datos.length()-1; i>=0; i--) {
                JSONObject item=datos.getJSONObject(i);
                texto.append(item.getString("fecha")).append(" · ").append(item.getString("monto")).append(" CUP\nDestino terminado en ").append(item.getString("destino")).append(item.has("textoOriginal") ? " · Original disponible" : " · Sin texto original completo").append(item.has("enviadoUid") ? " · Enviado a Gestor\n\n" : " · Pendiente de envío\n\n");
            }
            lista.setText(texto.toString());
        } catch (Exception e) { lista.setText("No se puede leer la lista cifrada. Los SMS originales permanecen en Mensajes."); }
    }
    private void importarAnteriores() {
        resultadoImportacion.setText("Revisando SMS anteriores…");
        new Thread(() -> {
            int agregados = 0, revisados = 0, erroresGuardado = 0; boolean fallo = false;
            try {
                long desde=System.currentTimeMillis()-30L*24*60*60*1000;
                try(Cursor cursor=getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI, new String[]{Telephony.Sms.BODY, Telephony.Sms.DATE},
                        "address = ? COLLATE NOCASE AND date >= ?", new String[]{"PAGOXMOVIL",Long.toString(desde)}, "date ASC")) {
                    if(cursor==null) throw new IllegalStateException();
                    while(cursor.moveToNext()) {
                        revisados++;
                        String cuerpo = cursor.getString(0); BpaParser.Movimiento movimiento;
                        try { movimiento = BpaParser.parse(cuerpo, java.time.Instant.ofEpochMilli(cursor.getLong(1)).atZone(java.time.ZoneId.systemDefault()).toLocalDate(), "recepcion"); }
                        catch(IllegalArgumentException otro) { continue; /* no conservar otros mensajes */ }
                        try { if (RegistroSeguro.agregar(getApplicationContext(), movimiento, BpaParser.originalSeguro(cuerpo))) agregados++; }
                        catch(Exception error) { erroresGuardado++; /* continuar sin borrar nada */ }
                    }
                }
                TrabajoSync.programar(getApplicationContext());
            } catch(Exception e) { fallo=true; }
            final int nuevos=agregados, total=revisados, errores=erroresGuardado; final boolean error=fallo;
            runOnUiThread(() -> { resultadoImportacion.setText(error ? "Importación incompleta. Los SMS originales siguen en Mensajes; podés reintentar." : "SMS revisados: " + total + ". Comprobantes nuevos o completados: " + nuevos + ". " + (errores > 0 ? "No se pudieron guardar " + errores + "; conservá los SMS y revisá los conflictos. " : "") + "La lista anterior se conserva."); actualizar(); });
        }).start();
    }
    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results); if (requestCode == 41) actualizar();
        if (requestCode == 42) { if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) importarAnteriores();
            else resultadoImportacion.setText("No se concedió acceso a SMS anteriores. No se leyó ningún mensaje."); }
    }
}
