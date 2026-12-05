package com.gestorweb.sms;
import android.content.Context;
final class TrabajoSync {
    static boolean fallo; static int programados;
    static void programar(Context c) { if (fallo) throw new IllegalStateException(); programados++; }
}
