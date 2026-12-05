package com.gestorweb.sms;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;

public final class SmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] partes = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (partes == null || partes.length == 0) return;
        // No procesar ni registrar información de otros remitentes.
        for (SmsMessage parte : partes) {
            if (parte == null || !"PAGOXMOVIL".equalsIgnoreCase(parte.getDisplayOriginatingAddress())) return;
        }
        final PendingResult pendiente = goAsync();
        final Context app = context.getApplicationContext();
        final java.time.LocalDate fechaRecepcion = java.time.LocalDate.now();
        try {
            new Thread(() -> {
                try {
                    StringBuilder texto = new StringBuilder();
                    for (SmsMessage parte : partes) {
                        String cuerpo = parte.getMessageBody();
                        if (cuerpo == null || texto.length() + cuerpo.length() > 4000) {
                            Diagnostico.recepcion(app, "Se recibió un SMS de PAGOXMOVIL incompleto o demasiado largo; no se guardó."); return;
                        }
                        texto.append(cuerpo);
                    }
                    String cuerpo = texto.toString();
                    BpaParser.Movimiento m;
                    try { m = BpaParser.parse(cuerpo, fechaRecepcion, "recepcion"); }
                    catch (IllegalArgumentException noEsComprobante) {
                        Diagnostico.recepcion(app, "Se recibió un SMS de PAGOXMOVIL, pero no coincide con los formatos BPA compatibles."); return;
                    }
                    String original = BpaParser.originalSeguro(cuerpo);
                    try { RegistroSeguro.agregar(app, m, original); }
                    catch (Exception error) {
                        Diagnostico.recepcion(app, "Se reconoció un comprobante, pero no se pudo guardar. Conservá el SMS original.");
                        Log.e("GestorSMS", "No se pudo guardar el comprobante; se conserva el SMS original."); return;
                    }
                    Diagnostico.recepcion(app, original == null
                        ? "Comprobante reconocido. No se guardó el texto completo porque contiene líneas no verificadas."
                        : "Comprobante reconocido con texto completo. Revisá la lista y la sincronización.");
                    try { TrabajoSync.programar(app); }
                    catch (Exception error) { Diagnostico.recepcion(app, "Comprobante guardado, pero no se pudo programar el envío. Usá Sincronizar ahora."); }
                } catch (RuntimeException error) {
                    Diagnostico.recepcion(app, "No se pudo procesar el SMS. Conservá el original en Mensajes.");
                    Log.e("GestorSMS", "No se pudo procesar el SMS; se conserva el SMS original.");
                } finally { pendiente.finish(); }
            }, "gestor-sms-recepcion").start();
        } catch (RuntimeException error) {
            pendiente.finish();
            Log.e("GestorSMS", "No se pudo iniciar la recepción; se conserva el SMS original.");
        }
    }
}
