package com.gestorweb.sms;
import android.content.Context;
final class RegistroSeguro {
    static boolean fallo; static int guardados; static String original; static BpaParser.Movimiento movimiento;
    static boolean agregar(Context c, BpaParser.Movimiento m, String texto) throws Exception {
        if (fallo) throw new Exception("fallo simulado"); guardados++; movimiento=m; original=texto; return true;
    }
}
