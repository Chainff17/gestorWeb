package com.gestorweb.sms;
public final class SitioSeguroTest {
    static void si(boolean x) { if (!x) throw new AssertionError(); }
    public static void main(String[] args) {
        si(SitioSeguro.esGestor(SitioSeguro.INICIO));
        si(SitioSeguro.esGestor("https://chainff17.github.io/gestorWeb/index.html?x=1#ok"));
        si(SitioSeguro.esGestor("https://chainff17.github.io:443/gestorWeb/"));
        for (String u : new String[]{"http://chainff17.github.io/gestorWeb/", "https://chainff17.github.io.evil.test/gestorWeb/", "https://chainff17.github.io@evil.test/gestorWeb/", "https://chainff17.github.io:444/gestorWeb/", "https://chainff17.github.io/otro/", "https://chainff17.github.io/gestorWeb-mal/", "https://chainff17.github.io/gestorWeb/../otro", "https://chainff17.github.io/gestorWeb/%2e%2e/otro", "https://chainff17.github.io/gestorWeb%2f../otro", "file:///gestorWeb/", "javascript:alert(1)"}) si(!SitioSeguro.esGestor(u));
        si(SitioSeguro.esHttpsExterno("https://example.com/"));
        si(!SitioSeguro.esHttpsExterno("intent://example.com"));
        si(!SitioSeguro.esHttpsExterno("http://example.com"));
        System.out.println("OK: navegación web limitada al proyecto y enlaces HTTPS");
    }
}
