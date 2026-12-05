import com.gestorweb.sms.BpaParser;
import java.time.LocalDate;

public final class ParserTest {
    static void ok(boolean value) { if (!value) throw new AssertionError(); }
    static void invalid(String sms, LocalDate fecha) {
        try { BpaParser.parse(sms,fecha,"recepcion"); throw new AssertionError("Se aceptó un SMS inválido"); }
        catch (IllegalArgumentException expected) { }
    }
    public static void main(String[] args) {
        // Ejemplos sintéticos; no contienen datos reales.
        String sms = "Banco Popular de Ahorro:  La Transferencia fue completada.\n\n Fecha: 2/12/2025\n\n Beneficiario: 9234XXXXXXXX1111\n\n Ordenante: 9212XXXXXXXX2222\n\n Monto: 50.25 CUP\n\n Nro. Transaccion: T123TEST\n\n Saldo restante: CR 900.00 CUP";
        ok(sms.equals(BpaParser.originalSeguro(sms)));
        ok(BpaParser.originalSeguro(sms + "\nPIN: 1234") == null);
        ok(BpaParser.originalSeguro(sms + "\nCodigo: 123456") == null);
        // Misma estructura de siete líneas mostrada por el usuario, con valores ficticios.
        String corto = "Banco Popular de Ahorro: La Transferencia fue completada.\nFecha: 4/12/2025\nBeneficiario: 9234XXXXXXXX1111\nOrdenante: 9212XXXXXXXX2222\nMonto: 37.00 CUP\nNro. Transaccion: TX000TEST\nSaldo restante: CR 900.00 CUP";
        ok(corto.equals(BpaParser.originalSeguro(corto))); ok(BpaParser.parse(corto).transaccion.equals("TX000TEST"));
        ok(corto.replace("\n", "\r\n").equals(BpaParser.originalSeguro(corto.replace("\n", "\r\n"))));
        BpaParser.Movimiento m=BpaParser.parse(sms);
        ok(m.fecha.equals("2025-12-02")); ok(m.importe.equals("50.25")); ok(m.fechaFuente.equals("sms"));
        ok(m.destinoFinal.equals("1111")); ok(m.transaccion.equals("T123TEST")); ok(m.tipo.equals("tarjeta"));
        for(String malo:new String[]{sms.replace("completada","rechazada"),sms.replace("2/12/2025","31/2/2025"),sms.replace("50.25 CUP","0.00 CUP"),sms.replace("50.25 CUP","50.25 USD"),sms+"\nMonto: 1.00 CUP",sms+"\nMonto: inválido",sms.replace("T123TEST",""),sms.replace("9234XXXXXXXX1111","XXXXXXXXXXXX"),sms+"\n"+sms}) invalid(malo,null);
        String wallet="Banco Popular de Ahorro:  La recarga de la cuenta CUP se realizo con exito.\n\n movil del monedero recargado:5350001111\n\n Importe Recargado:100.25 CUP.\n\n Id Monedero: TMW123456.\n\n Id Transaccion: BR123TEST\n\n Saldo Restante: 900.00 CUP.\n\n. Gracias por utilizar nuestros servicios.";
        ok(wallet.equals(BpaParser.originalSeguro(wallet)));
        ok(BpaParser.originalSeguro(wallet + "\nClave: 1234") == null);
        LocalDate recibida=LocalDate.of(2025,12,3); BpaParser.Movimiento w=BpaParser.parse(wallet,recibida,"recepcion");
        ok(w.tipo.equals("monedero")); ok(w.fecha.equals("2025-12-03")); ok(w.fechaFuente.equals("recepcion"));
        ok(w.importe.equals("100.25")); ok(w.destinoCompleto.equals("5350001111")); ok(w.destinoFinal.equals("1111"));
        ok(w.idMonedero.equals("TMW123456")); ok(w.transaccion.equals("BR123TEST"));
        ok(BpaParser.parse(wallet,recibida,"usuario").fechaFuente.equals("usuario"));
        invalid(wallet,null); invalid(wallet.replace("exito","error"),recibida); invalid(wallet.replace("100.25 CUP.","100.25 USD."),recibida);
        invalid(wallet+"\nId Monedero: TMW000.",recibida); invalid(wallet.replace("BR123TEST",""),recibida);
        invalid(wallet.replace("5350001111","12"),recibida); invalid(wallet+"\nId Transaccion: XYZ",recibida);
        invalid(sms+"\n"+wallet,recibida);
        System.out.println("OK: transferencias y monedero BPA, sin fechas inventadas");
    }
}
