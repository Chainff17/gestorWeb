package com.gestorweb.sms;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;

final class Nube {
    private static final String BASE="https://kpppgkamkglfmjshpnwv.supabase.co";
    private static final String PUBLICA="sb_publishable_2EQF4_-yjUoyvOeTinKmgw_HUYz1Mro";
    private static JSONObject post(String path, JSONObject body, String token) throws Exception {
        HttpURLConnection conn=(HttpURLConnection)new URL(BASE+path).openConnection();
        conn.setInstanceFollowRedirects(false); conn.setConnectTimeout(15000); conn.setReadTimeout(15000);
        conn.setRequestMethod("POST"); conn.setRequestProperty("apikey",PUBLICA);
        conn.setRequestProperty("Content-Type","application/json");
        if (token!=null) conn.setRequestProperty("Authorization","Bearer "+token);
        conn.setDoOutput(true);
        try {
            try (java.io.OutputStream out = conn.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            int code=conn.getResponseCode();
            if(code<200 || code>=300) throw new IOException("Error de conexión o sesión ("+code+")");
            try (InputStream in=conn.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
                byte[] bytes=new byte[4096]; int n; while((n=in.read(bytes))!=-1) { if(out.size()+n>1000000) throw new IOException("Respuesta demasiado grande"); out.write(bytes,0,n); }
                return new JSONObject(out.toString("UTF-8"));
            }
        } finally { conn.disconnect(); }
    }
    static synchronized void ingresar(Context c, String email, String password) throws Exception {
        JSONObject login=new JSONObject(); login.put("email",email); login.put("password",password);
        JSONObject respuesta=post("/auth/v1/token?grant_type=password", login, null);
        JSONObject anterior=RegistroSeguro.sesion(c); String uid=respuesta.getJSONObject("user").getString("id");
        if(anterior!=null && !anterior.getString("uid").equals(uid)) throw new IOException("La cola ya pertenece a otra cuenta. No se cambió la sesión.");
        JSONObject sesion=new JSONObject(); sesion.put("uid",uid); sesion.put("access",respuesta.getString("access_token"));
        sesion.put("refresh",respuesta.getString("refresh_token"));
        sesion.put("vence",System.currentTimeMillis()+respuesta.getLong("expires_in")*1000-120000);
        RegistroSeguro.guardarSesion(c,sesion);
    }
    private static JSONObject renovar(Context c, JSONObject sesion) throws Exception {
        if(System.currentTimeMillis()<sesion.getLong("vence")) return sesion;
        JSONObject input=new JSONObject(); input.put("refresh_token",sesion.getString("refresh"));
        JSONObject respuesta=post("/auth/v1/token?grant_type=refresh_token",input,null);
        if(!sesion.getString("uid").equals(respuesta.getJSONObject("user").getString("id"))) throw new IOException("Cuenta inesperada");
        sesion.put("access",respuesta.getString("access_token")); sesion.put("refresh",respuesta.getString("refresh_token"));
        sesion.put("vence",System.currentTimeMillis()+respuesta.getLong("expires_in")*1000-120000);
        RegistroSeguro.guardarSesion(c,sesion); return sesion;
    }
    static synchronized int sincronizar(Context c) throws Exception {
        JSONObject sesion=RegistroSeguro.sesion(c);
        if(sesion==null) throw new IOException("Iniciá sesión primero.");
        JSONArray lista=RegistroSeguro.leer(c); int enviados=0; boolean conflicto=false;
        for(int i=0;i<lista.length();i++) {
            JSONObject item=lista.getJSONObject(i);
            if (sesion.getString("uid").equals(item.optString("enviadoUid"))) continue;
            sesion=renovar(c,sesion); JSONObject params=new JSONObject();
            params.put("p_referencia",item.getString("transaccion")); params.put("p_fecha",item.getString("fecha"));
            params.put("p_monto",item.getString("monto")); params.put("p_destino",item.getString("destino"));
            params.put("p_tipo",item.optString("tipo","tarjeta"));
            params.put("p_fecha_fuente",item.optString("fechaFuente","sms"));
            params.put("p_destino_completo",item.has("destinoCompleto") ? item.getString("destinoCompleto") : JSONObject.NULL);
            params.put("p_id_monedero",item.has("idMonedero") ? item.getString("idMonedero") : JSONObject.NULL);
            params.put("p_texto_original",item.has("textoOriginal") ? item.getString("textoOriginal") : JSONObject.NULL);
            JSONObject respuesta=post("/rest/v1/rpc/gestor_recibir_sms_bpa_v3",params,sesion.getString("access"));
            if (!respuesta.optBoolean("ok",false)) { conflicto=true; continue; }
            RegistroSeguro.marcarEnviado(c,item,sesion.getString("uid")); enviados++;
        }
        if (conflicto) throw new IOException("Referencia duplicada con datos distintos. Revisá el SMS.");
        return enviados;
    }
    private Nube() { }
}
