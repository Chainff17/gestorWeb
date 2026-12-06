package com.gestorweb.sms;
import java.net.URI;
import java.util.Locale;

/** Solo la ruta del proyecto dentro del dominio, no otros repositorios del mismo origen. */
final class SitioSeguro {
    static final String INICIO = "https://chainff17.github.io/gestorWeb/";
    static boolean esGestor(String url) {
        try {
            URI u = new URI(url);
            if (!"https".equalsIgnoreCase(u.getScheme()) || u.getHost() == null ||
                !"chainff17.github.io".equals(u.getHost().toLowerCase(Locale.ROOT)) ||
                u.getUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)) return false;
            String p = u.getRawPath();
            if (p == null || !(p.equals("/gestorWeb") || p.startsWith("/gestorWeb/"))) return false;
            // Las codificaciones y segmentos ambiguos podrían escapar a otra ruta del mismo origen.
            if (!p.matches("/[A-Za-z0-9_./-]*")) return false;
            for (String segmento : p.split("/", -1)) if (segmento.equals(".") || segmento.equals("..")) return false;
            return true;
        } catch (Exception e) { return false; }
    }
    static boolean esHttpsExterno(String url) {
        try {
            URI u = new URI(url);
            return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && u.getUserInfo() == null;
        } catch (Exception e) { return false; }
    }
    private SitioSeguro() { }
}
