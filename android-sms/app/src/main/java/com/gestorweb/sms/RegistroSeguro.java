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

/** Datos mínimos, cifrados en el almacenamiento privado del dispositivo. */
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
    static synchronized boolean agregar(Context c, BpaParser.Movimiento m) throws Exception {
        JSONArray lista = leer(c);
        for (int i = 0; i < lista.length(); i++) {
            JSONObject item = lista.getJSONObject(i);
            // Descartar solo duplicados idénticos; una referencia con datos distintos se conserva para revisión.
            if (item.optString("fecha").equals(m.fecha) && item.optString("transaccion").equals(m.transaccion)
                    && item.optString("monto").equals(m.importe) && item.optString("destino").equals(m.destinoFinal)) return false;
        }
        JSONObject item = new JSONObject();
        item.put("fecha", m.fecha); item.put("monto", m.importe);
        item.put("destino", m.destinoFinal); item.put("transaccion", m.transaccion);
        lista.put(item); escribir(c, lista); return true;
    }
    static synchronized void borrar(Context c) throws Exception { escribir(c, new JSONArray()); }
    private RegistroSeguro() { }
}
