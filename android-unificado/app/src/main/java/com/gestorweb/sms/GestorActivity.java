package com.gestorweb.sms;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/** Contenedor limitado a Gestor; no comparte tokens ni expone puentes JavaScript. */
public final class GestorActivity extends Activity {
    private WebView web;
    private void navegador(String url) {
        if (!SitioSeguro.esHttpsExterno(url)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (Exception e) { Toast.makeText(this,"No se pudo abrir el navegador.",Toast.LENGTH_LONG).show(); }
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        TextView aviso = new TextView(this);
        aviso.setPadding(12,8,12,8); aviso.setTextColor(Color.rgb(0,65,45));
        aviso.setText("Prueba independiente. Iniciá sesión con la MISMA cuenta de Gestor aquí y en Recepción SMS: las sesiones son separadas. Sincronizá antes de cambiar de dispositivo. Para copias, archivos y compartir, usá el navegador hasta verificarlos.");
        root.addView(aviso);
        LinearLayout barra = new LinearLayout(this); barra.setOrientation(LinearLayout.HORIZONTAL);
        Button sms = new Button(this); sms.setText("Recepción SMS"); sms.setOnClickListener(v -> startActivity(new Intent(this, MainActivity.class)));
        Button browser = new Button(this); browser.setText("Abrir navegador"); browser.setOnClickListener(v -> navegador(SitioSeguro.INICIO));
        barra.addView(sms, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        barra.addView(browser, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        root.addView(barra);
        web = new WebView(this); root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1)); setContentView(root);
        WebSettings ajustes = web.getSettings();
        ajustes.setJavaScriptEnabled(true); ajustes.setDomStorageEnabled(true);
        ajustes.setAllowFileAccess(false); ajustes.setAllowContentAccess(false);
        ajustes.setGeolocationEnabled(false); ajustes.setJavaScriptCanOpenWindowsAutomatically(false);
        ajustes.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!request.isForMainFrame()) return false;
                if (SitioSeguro.esGestor(url)) return false;
                if (request.hasGesture() && SitioSeguro.esHttpsExterno(url)) navegador(url);
                else Toast.makeText(GestorActivity.this,"Enlace externo o no seguro bloqueado.",Toast.LENGTH_SHORT).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                if (!SitioSeguro.esGestor(url) || isFinishing()) { result.cancel(); return true; }
                new AlertDialog.Builder(GestorActivity.this).setTitle("Confirmar en Gestor").setMessage(message)
                    .setPositiveButton("Confirmar", (dialog, which) -> result.confirm())
                    .setNegativeButton("Cancelar", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
            @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                if (!SitioSeguro.esGestor(url) || isFinishing()) { result.cancel(); return true; }
                new AlertDialog.Builder(GestorActivity.this).setTitle("Gestor").setMessage(message)
                    .setPositiveButton("Aceptar", (dialog, which) -> result.confirm())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                callback.onReceiveValue(null);
                Toast.makeText(GestorActivity.this,"Para importar archivos abrí Gestor en el navegador.",Toast.LENGTH_LONG).show(); return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) -> Toast.makeText(this,"Para descargar copias y archivos abrí Gestor en el navegador.",Toast.LENGTH_LONG).show());
        web.loadUrl(SitioSeguro.INICIO);
    }
    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        if (web != null) { ((ViewGroup)web.getParent()).removeView(web); web.destroy(); web = null; }
        super.onDestroy();
    }
}
