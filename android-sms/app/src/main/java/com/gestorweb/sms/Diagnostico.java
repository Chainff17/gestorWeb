package com.gestorweb.sms;

import android.content.Context;

/** Solo estado técnico genérico: nunca guarda SMS, remitentes, montos ni referencias. */
final class Diagnostico {
    private static final String PREFS = "estado_recepcion";
    static void recepcion(Context context, String estado) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("ultimo", estado).apply();
    }
    static String recepcion(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("ultimo", "Aún no se registró un SMS nuevo de PAGOXMOVIL en esta app.");
    }
    private Diagnostico() { }
}
