package com.gestorweb.sms;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Deliberadamente restringido al único formato conocido. No autentica el SMS. */
public final class BpaParser {
    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.MULTILINE | Pattern.UNICODE_CASE;
    private static final Pattern CABECERA = Pattern.compile("^[ \\t]*Banco Popular de Ahorro:[ \\t]*La Transferencia fue completada\\.[ \\t]*\\r?$", FLAGS);
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("d/M/uuuu").withResolverStyle(ResolverStyle.STRICT);

    public static final class Movimiento {
        public final String fecha, importe, destinoFinal, transaccion;
        Movimiento(String fecha, String importe, String destinoFinal, String transaccion) {
            this.fecha = fecha; this.importe = importe; this.destinoFinal = destinoFinal; this.transaccion = transaccion;
        }
    }
    private static String campo(String sms, String nombre, String valor) {
        Matcher matcher = Pattern.compile("^[ \\t]*" + Pattern.quote(nombre) + ":[ \\t]*([^\\r\\n]*)", FLAGS).matcher(sms);
        if (!matcher.find()) throw new IllegalArgumentException("Campo ausente");
        String resultado = matcher.group(1).trim();
        if (matcher.find() || !resultado.matches(valor)) throw new IllegalArgumentException("Campo inválido o duplicado");
        return resultado;
    }
    public static Movimiento parse(String sms) {
        if (sms == null || sms.length() > 4000) throw new IllegalArgumentException("SMS inválido");
        Matcher header = CABECERA.matcher(sms);
        if (!header.find() || header.find()) throw new IllegalArgumentException("Formato desconocido");
        String fecha = campo(sms, "Fecha", "[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}");
        LocalDate fechaReal;
        try { fechaReal = LocalDate.parse(fecha, FECHA); }
        catch (DateTimeException ex) { throw new IllegalArgumentException("Fecha inválida"); }
        if (fechaReal.getYear() < 2000 || fechaReal.getYear() > 2100) throw new IllegalArgumentException("Fecha inválida");
        String montoConMoneda = campo(sms, "Monto", "[0-9]{1,9}\\.[0-9]{2} CUP");
        String monto = montoConMoneda.substring(0, montoConMoneda.length() - 4);
        if (new BigDecimal(monto).signum() <= 0) throw new IllegalArgumentException("Monto inválido");
        String destino = campo(sms, "Beneficiario", "[0-9Xx*]{8,24}");
        String finalDestino = destino.substring(destino.length() - 4);
        if (!finalDestino.matches("[0-9]{4}")) throw new IllegalArgumentException("Destino inválido");
        String referencia = campo(sms, "Nro. Transaccion", "[A-Za-z0-9-]{1,80}");
        return new Movimiento(fechaReal.toString(), monto, finalDestino, referencia);
    }
    private BpaParser() { }
}
