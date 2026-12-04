package com.gestorweb.sms;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Analiza únicamente formatos conocidos. No autentica el SMS ni la acreditación. */
public final class BpaParser {
    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.MULTILINE | Pattern.UNICODE_CASE;
    private static final Pattern TARJETA = Pattern.compile("^[ \\t]*Banco Popular de Ahorro:[ \\t]*La Transferencia fue completada\\.[ \\t]*\\r?$", FLAGS);
    private static final Pattern MONEDERO = Pattern.compile("^[ \\t]*Banco Popular de Ahorro:[ \\t]*La recarga de la cuenta CUP se realizo con exito\\.[ \\t]*\\r?$", FLAGS);
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("d/M/uuuu").withResolverStyle(ResolverStyle.STRICT);

    public static final class Movimiento {
        public final String fecha, fechaFuente, importe, destinoFinal, transaccion, tipo, destinoCompleto, idMonedero;
        Movimiento(String fecha, String fuente, String importe, String destinoFinal, String transaccion, String tipo, String destinoCompleto, String idMonedero) {
            this.fecha=fecha; this.fechaFuente=fuente; this.importe=importe; this.destinoFinal=destinoFinal;
            this.transaccion=transaccion; this.tipo=tipo; this.destinoCompleto=destinoCompleto; this.idMonedero=idMonedero;
        }
    }
    private static String campo(String sms, String nombre, String valor) {
        Matcher matcher=Pattern.compile("^[ \\t]*"+Pattern.quote(nombre)+":[ \\t]*([^\\r\\n]*)",FLAGS).matcher(sms);
        if (!matcher.find()) throw new IllegalArgumentException("Campo ausente: " + nombre);
        String resultado=matcher.group(1).trim();
        if (matcher.find() || !resultado.matches(valor)) throw new IllegalArgumentException("Campo inválido o duplicado: " + nombre);
        return resultado;
    }
    private static int contar(Pattern p, String sms) { Matcher m=p.matcher(sms); int n=0; while(m.find()) n++; return n; }
    private static String importe(String texto) {
        String valor=texto.replaceFirst(" CUP\\.?$", "");
        if (new BigDecimal(valor).signum() <= 0) throw new IllegalArgumentException("Monto inválido");
        return valor;
    }
    public static Movimiento parse(String sms) { return parse(sms, null, null); }
    public static Movimiento parse(String sms, LocalDate fechaExterna, String fuenteExterna) {
        if (sms == null || sms.length() > 4000) throw new IllegalArgumentException("SMS inválido");
        int tarjetas=contar(TARJETA,sms), monederos=contar(MONEDERO,sms);
        if (tarjetas+monederos != 1) throw new IllegalArgumentException("Formato desconocido o ambiguo");
        boolean tarjeta=tarjetas == 1;
        if(tarjeta) {
            String fecha=campo(sms,"Fecha","[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}"); LocalDate fechaReal;
            try { fechaReal=LocalDate.parse(fecha,FECHA); } catch(DateTimeException ex) { throw new IllegalArgumentException("Fecha inválida"); }
            if(fechaReal.getYear()<2000 || fechaReal.getYear()>2100) throw new IllegalArgumentException("Fecha inválida");
            String monto=importe(campo(sms,"Monto","[0-9]{1,9}\\.[0-9]{2} CUP"));
            String destino=campo(sms,"Beneficiario","[0-9Xx*]{8,24}"); String fin=destino.substring(destino.length()-4);
            if(!fin.matches("[0-9]{4}")) throw new IllegalArgumentException("Destino inválido");
            return new Movimiento(fechaReal.toString(),"sms",monto,fin,campo(sms,"Nro. Transaccion","[A-Za-z0-9-]{1,80}"),"tarjeta",null,null);
        }
        // Este formato no incluye fecha: solo usar la de recepción o la indicada por el usuario.
        if(fechaExterna==null || fechaExterna.getYear()<2000 || fechaExterna.getYear()>2100 || !("recepcion".equals(fuenteExterna) || "usuario".equals(fuenteExterna))) throw new IllegalArgumentException("La recarga requiere fecha de recepción o fecha indicada");
        String destino=campo(sms,"movil del monedero recargado","(?:53)?[0-9]{8}");
        String monto=importe(campo(sms,"Importe Recargado","[0-9]{1,9}\\.[0-9]{2} CUP\\.?"));
        String id=campo(sms,"Id Monedero","[A-Za-z0-9-]{1,80}\\.?").replaceFirst("\\.$","");
        String ref=campo(sms,"Id Transaccion","[A-Za-z0-9-]{1,80}\\.?").replaceFirst("\\.$","");
        return new Movimiento(fechaExterna.toString(),fuenteExterna,monto,destino.substring(destino.length()-4),ref,"monedero",destino,id);
    }
    /** Solo permite el texto íntegro si todas las líneas corresponden a los formatos conocidos.
     * Una línea desconocida se descarta de la copia íntegra, no del movimiento extraído. */
    public static String originalSeguro(String sms) {
        String[] lineas = sms.split("\\r?\\n", -1);
        String permitida = "(?i)^(?:Banco Popular de Ahorro:[ \\t]*(?:La Transferencia fue completada\\.|La recarga de la cuenta CUP se realizo con exito\\.)|Fecha:[ \\t]*[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}|Beneficiario:[ \\t]*[0-9Xx*]{8,24}|Ordenante:[ \\t]*[0-9Xx*]{8,24}|Monto:[ \\t]*[0-9]{1,9}\\.[0-9]{2} CUP|Nro\\. Transaccion:[ \\t]*[A-Za-z0-9-]{1,80}|movil del monedero recargado:[ \\t]*(?:53)?[0-9]{8}|Importe Recargado:[ \\t]*[0-9]{1,9}\\.[0-9]{2} CUP\\.?|Id Monedero:[ \\t]*[A-Za-z0-9-]{1,80}\\.?|Id Transaccion:[ \\t]*[A-Za-z0-9-]{1,80}\\.?|Saldo restante:[ \\t]*(?:CR[ \\t]+)?[0-9]{1,12}\\.[0-9]{2} CUP\\.?|\\.?[ \\t]*Gracias por utilizar nuestros servicios\\.)$";
        for (String linea : lineas) {
            String limpia=linea.trim();
            if (!lineaSegura(limpia, permitida)) return null;
        }
        return sms;
    }
    private static boolean lineaSegura(String linea, String permitida) {
        return linea.isEmpty() || linea.matches(permitida);
    }
    private BpaParser() { }
}
