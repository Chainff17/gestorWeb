package com.gestorweb.sms;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Comprobantes cifrados en el almacenamiento privado del dispositivo. */
final class RegistroSeguro {
    private static final String ALIAS = "gestor_sms_pendientes_v1";
    private static SecretKey clave() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return kg.generateKey();
    }
    private static AtomicFile archivo(Context c) { return new AtomicFile(new File(c.getFilesDir(), "pendientes.enc")); }
    static synchronized JSONArray leer(Context c) throws Exception {
        AtomicFile archivo = archivo(c);
        if (!archivo.getBaseFile().exists()) return new JSONArray();
        JSONObject envoltura = new JSONObject(new String(archivo.readFully(), java.nio.charset.StandardCharsets.UTF_8));
        byte[] iv = Base64.decode(envoltura.getString("iv"), Base64.NO_WRAP);
        byte[] datos = Base64.decode(envoltura.getString("datos"), Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, clave(), new GCMParameterSpec(128, iv));
        return new JSONArray(new String(cipher.doFinal(datos), java.nio.charset.StandardCharsets.UTF_8));
    }
    private static void escribir(Context c, JSONArray lista) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, clave());
        byte[] cifrado = cipher.doFinal(lista.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        JSONObject env = new JSONObject();
        env.put("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP));
        env.put("datos", Base64.encodeToString(cifrado, Base64.NO_WRAP));
        AtomicFile archivo = archivo(c); FileOutputStream out = null;
        try {
            out = archivo.startWrite(); out.write(env.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            archivo.finishWrite(out);
        } catch (Exception e) { if (out != null) archivo.failWrite(out); throw e; }
    }
    static synchronized boolean agregar(Context c, BpaParser.Movimiento m, String original) throws Exception {
        JSONArray lista = leer(c);
        for (int i = 0; i < lista.length(); i++) {
            JSONObject item = lista.getJSONObject(i);
            // Descartar solo duplicados idénticos; una referencia con datos distintos se conserva para revisión.
            if (item.optString("fecha").equals(m.fecha) && item.optString("transaccion").equals(m.transaccion)
                    && item.optString("monto").equals(m.importe) && item.optString("destino").equals(m.destinoFinal)
                    && item.optString("tipo", "tarjeta").equals(m.tipo) && item.optString("idMonedero", "").equals(m.idMonedero == null ? "" : m.idMonedero)
                    && item.optString("destinoCompleto", "").equals(m.destinoCompleto == null ? "" : m.destinoCompleto)) {
                if (original != null && !item.has("textoOriginal")) { item.put("textoOriginal",original); item.remove("enviadoUid"); escribir(c,lista); return true; }
                if (original == null || original.equals(item.optString("textoOriginal", ""))) return false;
                throw new IllegalStateException("Texto original diferente para la misma referencia");
            }
        }
        JSONObject item = new JSONObject();
        item.put("fecha", m.fecha); item.put("monto", m.importe);
        item.put("destino", m.destinoFinal); item.put("transaccion", m.transaccion);
        item.put("tipo",m.tipo); item.put("fechaFuente",m.fechaFuente);
        if (m.destinoCompleto != null) item.put("destinoCompleto",m.destinoCompleto);
        if (m.idMonedero != null) item.put("idMonedero",m.idMonedero);
        if (original != null) item.put("textoOriginal",original);
        lista.put(item); escribir(c, lista); return true;
    }
    static synchronized void marcarEnviado(Context c, JSONObject buscado, String uid) throws Exception {
        JSONArray lista=leer(c);
        for(int i=0;i<lista.length();i++) {
            JSONObject item=lista.getJSONObject(i);
            if(item.optString("fecha").equals(buscado.optString("fecha")) && item.optString("monto").equals(buscado.optString("monto"))
                    && item.optString("destino").equals(buscado.optString("destino")) && item.optString("transaccion").equals(buscado.optString("transaccion"))
                    && item.optString("tipo", "tarjeta").equals(buscado.optString("tipo", "tarjeta"))
                    && item.optString("idMonedero", "").equals(buscado.optString("idMonedero", ""))
                    && item.optString("destinoCompleto", "").equals(buscado.optString("destinoCompleto", ""))
                    && item.optString("textoOriginal", "").equals(buscado.optString("textoOriginal", ""))) {
                item.put("enviadoUid",uid); escribir(c,lista); return;
            }
        }
        throw new IllegalStateException("El registro cambió durante el envío");
    }
    static synchronized void borrar(Context c) throws Exception { escribir(c, new JSONArray()); }
    static synchronized JSONObject sesion(Context c) throws Exception {
        File f = new File(c.getFilesDir(), "sesion.enc"); if (!f.exists()) return null;
        JSONObject e = new JSONObject(new String(new AtomicFile(f).readFully(), java.nio.charset.StandardCharsets.UTF_8));
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, clave(), new GCMParameterSpec(128, Base64.decode(e.getString("iv"), Base64.NO_WRAP)));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(e.getString("datos"), Base64.NO_WRAP)), java.nio.charset.StandardCharsets.UTF_8));
    }
    static synchronized void guardarSesion(Context c, JSONObject sesion) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, clave());
        JSONObject e = new JSONObject(); e.put("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP));
        e.put("datos", Base64.encodeToString(cipher.doFinal(sesion.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)), Base64.NO_WRAP));
        AtomicFile file = new AtomicFile(new File(c.getFilesDir(), "sesion.enc")); FileOutputStream out = null;
        try { out = file.startWrite(); out.write(e.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); file.finishWrite(out); }
        catch (Exception ex) { if (out != null) file.failWrite(out); throw ex; }
    }
    // Registros nunca se eliminan durante el envío: la nube rechaza reintentos duplicados.
    private RegistroSeguro() { }
}
