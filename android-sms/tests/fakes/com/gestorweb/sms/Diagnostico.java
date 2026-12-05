package com.gestorweb.sms;
import android.content.Context;
final class Diagnostico {
    static String ultimo;
    static void recepcion(Context context, String estado) { ultimo=estado; }
}
