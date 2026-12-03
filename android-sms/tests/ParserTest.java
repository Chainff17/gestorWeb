import com.gestorweb.sms.BpaParser;

public final class ParserTest {
    static void ok(boolean value) { if (!value) throw new AssertionError(); }
    static void invalid(String sms) {
        try { BpaParser.parse(sms); throw new AssertionError("Se aceptó un SMS inválido"); }
        catch (IllegalArgumentException expected) { }
    }
    public static void main(String[] args) {
        // Ejemplo sintético; no incluye datos reales del usuario.
        String sms = "Banco Popular de Ahorro:  La Transferencia fue completada.\n\n Fecha: 2/12/2025\n\n Beneficiario: 9234XXXXXXXX1111\n\n Ordenante: 9212XXXXXXXX2222\n\n Monto: 50.25 CUP\n\n Nro. Transaccion: T123TEST\n\n Saldo restante: CR 900.00 CUP";
        BpaParser.Movimiento m = BpaParser.parse(sms);
        ok(m.fecha.equals("2025-12-02")); ok(m.importe.equals("50.25"));
        ok(m.destinoFinal.equals("1111")); ok(m.transaccion.equals("T123TEST"));
        invalid(sms.replace("completada", "rechazada"));
        invalid(sms.replace("2/12/2025", "31/2/2025"));
        invalid(sms.replace("50.25 CUP", "0.00 CUP"));
        invalid(sms.replace("50.25 CUP", "50.25 USD"));
        invalid(sms + "\nMonto: 1.00 CUP");
        invalid(sms + "\nMonto: inválido");
        invalid(sms.replace("T123TEST", ""));
        invalid(sms.replace("9234XXXXXXXX1111", "XXXXXXXXXXXX"));
        invalid(sms + "\n" + sms);
        System.out.println("OK: analizador BPA Android con datos sintéticos");
    }
}
