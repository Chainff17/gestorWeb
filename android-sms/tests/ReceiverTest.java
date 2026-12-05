package com.gestorweb.sms;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public final class ReceiverTest {
    private static final String ACCION=Telephony.Sms.Intents.SMS_RECEIVED_ACTION;
    private static final String SMS="Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 2/12/2025\nBeneficiario: 9234XXXXXXXX1111\nOrdenante: 9212XXXXXXXX2222\nMonto: 50.25 CUP\nNro. Transaccion: T123TEST\nSaldo restante: CR 900.00 CUP";
    static void ok(boolean value) { if(!value) throw new AssertionError(); }
    static void reset() { BroadcastReceiver.ultimo=null; Diagnostico.ultimo=null; RegistroSeguro.fallo=false; RegistroSeguro.guardados=0; RegistroSeguro.original=null; TrabajoSync.fallo=false; TrabajoSync.programados=0; }
    static void recibir(String cuerpo) throws Exception {
        int corte=cuerpo.length()/2;
        new SmsReceiver().onReceive(new Context(),new Intent(ACCION,new SmsMessage("PAGOXMOVIL",cuerpo.substring(0,corte)),new SmsMessage("PAGOXMOVIL",cuerpo.substring(corte))));
        ok(BroadcastReceiver.ultimo!=null && BroadcastReceiver.ultimo.await());
    }
    public static void main(String[] args) throws Exception {
        reset(); recibir(SMS); ok(RegistroSeguro.guardados==1 && SMS.equals(RegistroSeguro.original)); ok(TrabajoSync.programados==1 && Diagnostico.ultimo.contains("texto completo"));
        reset(); recibir(SMS+"\nPIN: 1234"); ok(RegistroSeguro.guardados==1 && RegistroSeguro.original==null && Diagnostico.ultimo.contains("no verificadas"));
        reset(); recibir(SMS.replace("completada","rechazada")); ok(RegistroSeguro.guardados==0 && TrabajoSync.programados==0 && Diagnostico.ultimo.contains("no coincide"));
        reset(); RegistroSeguro.fallo=true; recibir(SMS); ok(RegistroSeguro.guardados==0 && TrabajoSync.programados==0 && Diagnostico.ultimo.contains("no se pudo guardar"));
        reset(); TrabajoSync.fallo=true; recibir(SMS); ok(RegistroSeguro.guardados==1 && Diagnostico.ultimo.contains("no se pudo programar"));
        reset(); new SmsReceiver().onReceive(new Context(),new Intent(ACCION,new SmsMessage("OTRO",SMS))); ok(BroadcastReceiver.ultimo==null && RegistroSeguro.guardados==0 && Diagnostico.ultimo==null);
        System.out.println("OK: recepción asíncrona, filtro, errores y conservación de original sintético");
    }
}
