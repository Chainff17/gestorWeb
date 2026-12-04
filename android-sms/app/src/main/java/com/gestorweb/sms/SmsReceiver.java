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
        StringBuilder texto = new StringBuilder();
        for (SmsMessage parte : partes) {
            if (parte == null || !"PAGOXMOVIL".equalsIgnoreCase(parte.getDisplayOriginatingAddress())) return;
            texto.append(parte.getMessageBody());
            if (texto.length() > 4000) return;
        }
        try { RegistroSeguro.agregar(context, BpaParser.parse(texto.toString(), java.time.LocalDate.now(), "recepcion"), BpaParser.originalSeguro(texto.toString())); TrabajoSync.programar(context); }
        catch (IllegalArgumentException noEsComprobante) { /* No almacenar otros SMS, incluidos códigos de acceso. */ }
        catch (Exception error) { Log.e("GestorSMS", "No se pudo guardar el comprobante. El SMS original permanece en Mensajes."); }
    }
}
