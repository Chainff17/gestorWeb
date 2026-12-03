package com.gestorweb.sms;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
public final class Reinicio extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent intent) {
        if (intent != null && Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) TrabajoSync.programar(c);
    }
}
