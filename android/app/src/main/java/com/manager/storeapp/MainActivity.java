package com.manager.storeapp;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {

    private static final int REQUEST_STARTUP_PERMISSIONS = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestStartupPermissionsIfNeeded();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handlePosWidgetOrShortcutIntent(intent);
    }

    private void requestStartupPermissionsIfNeeded() {
        List<String> needed = new ArrayList<>();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            }
        }

        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), REQUEST_STARTUP_PERMISSIONS);
        }
    }

    private boolean isPosCameraIntent(Intent intent) {
        if (intent == null) return false;
        if (PosWidgetProvider.ACTION_OPEN_POS_CAMERA.equals(intent.getAction())) {
            return true;
        }
        if (intent.getBooleanExtra("open_pos_camera", false)) {
            return true;
        }
        Uri data = intent.getData();
        if (data != null && "manager".equalsIgnoreCase(data.getScheme()) && "pos".equalsIgnoreCase(data.getHost())) {
            return true;
        }
        return false;
    }

    private void handlePosWidgetOrShortcutIntent(Intent intent) {
        if (!isPosCameraIntent(intent)) return;
        Bridge capBridge = getBridge();
        if (capBridge == null) return;
        WebView webView = capBridge.getWebView();
        if (webView == null) return;

        String baseUrl = capBridge.getServerUrl() != null ? capBridge.getServerUrl() : capBridge.getLocalUrl();
        if (baseUrl == null) return;
        String normalizedBase = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;

        webView.post(() -> {
            String currentUrl = webView.getUrl();
            if (currentUrl != null && currentUrl.startsWith(normalizedBase) && webView.getProgress() == 100) {
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('manager:open-pos-camera'));", null);
            } else {
                webView.loadUrl(normalizedBase + "/?section=pos&scanner=camera");
            }
        });
    }
}
