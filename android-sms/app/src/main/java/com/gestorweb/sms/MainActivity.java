package com.gestorweb.sms;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private TextView estado, lista;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        int pad = (int)(18 * getResources().getDisplayMetrics().density);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(pad,pad,pad,pad);
        ScrollView scroll = new ScrollView(this); scroll.addView(root); setContentView(scroll);
        TextView titulo = new TextView(this); titulo.setText("Gestor SMS · prueba local"); titulo.setTextSize(24); titulo.setTextColor(Color.rgb(0,100,72)); root.addView(titulo);
        TextView info = new TextView(this);
        info.setText("Esta versión de prueba NO envía datos a Gestor ni modifica saldos. Con tu permiso, revisa SMS nuevos de PAGOXMOVIL y guarda en este teléfono solo comprobantes BPA compatibles. No lee mensajes anteriores. No guarda el texto completo, claves ni PIN.\n\nUn SMS no demuestra que el dinero llegó al destinatario. Verificá en el banco. El teléfono debe permanecer encendido.");
        info.setTextSize(16); info.setPadding(0,pad,0,pad); root.addView(info);
        estado = new TextView(this); estado.setTextSize(16); root.addView(estado);
        Button permiso = new Button(this); permiso.setText("Habilitar recepción de SMS");
        permiso.setOnClickListener(v -> {
            if (checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED) { actualizar(); return; }
            new AlertDialog.Builder(this).setTitle("Permiso para recibir SMS")
                .setMessage("Android permitirá recibir mensajes nuevos. Solo procesamos el formato indicado; no se envía nada ni se guarda el SMS completo. Podés quitar el permiso en Ajustes.")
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
        Button actualizar = new Button(this); actualizar.setText("Actualizar lista"); actualizar.setOnClickListener(v -> actualizar()); root.addView(actualizar);
        lista = new TextView(this); lista.setTextSize(16); lista.setPadding(0,pad,0,pad); lista.setGravity(Gravity.START); root.addView(lista);
        Button borrar = new Button(this); borrar.setText("Borrar lista local de prueba");
        borrar.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Borrar lista local")
            .setMessage("Se eliminarán los datos guardados por esta app. No se borrarán los SMS originales. No hay sincronización ni copia en la nube.")
            .setNegativeButton("Cancelar", null).setPositiveButton("Borrar", (dialog, which) -> {
                try { RegistroSeguro.borrar(this); actualizar(); } catch (Exception e) { lista.setText("No se pudo borrar la lista local."); }
            }).show()); root.addView(borrar);
    }
    @Override protected void onResume() { super.onResume(); if (lista != null) actualizar(); }
    private void actualizar() {
        estado.setText(checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
                ? "Recepción de SMS: habilitada" : "Recepción de SMS: desactivada");
        try {
            JSONArray datos = RegistroSeguro.leer(this);
            if (datos.length() == 0) { lista.setText("Sin comprobantes nuevos compatibles."); return; }
            StringBuilder texto = new StringBuilder("Pendientes solo en este teléfono:\n\n");
            for (int i=datos.length()-1; i>=0; i--) {
                JSONObject item=datos.getJSONObject(i);
                texto.append(item.getString("fecha")).append(" · ").append(item.getString("monto")).append(" CUP\nDestino terminado en ").append(item.getString("destino")).append("\n\n");
            }
            lista.setText(texto.toString());
        } catch (Exception e) { lista.setText("No se puede leer la lista cifrada. Los SMS originales permanecen en Mensajes."); }
    }
    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results); if (requestCode == 41) actualizar();
    }
}
