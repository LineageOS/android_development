/**
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under the
 * License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the specific language governing
 * permissions and limitations under the License.
 */

package com.android.memorylab;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.ArrayList;
import java.util.List;

public class WebViewActivity extends Activity {
    private static final List<WebView> sLeakedWebViews = new ArrayList<>();
    private WebView mWebView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_webview);

        // NOTE: setWebContentsDebuggingEnabled(true) allows any Chrome instance on a connected
        // host to inspect your WebView. In production, this should only be enabled for
        // debuggable builds or gated behind a developer setting.
        WebView.setWebContentsDebuggingEnabled(true);

        mWebView = findViewById(R.id.webview);
        WebSettings settings = mWebView.getSettings();
        // NOTE: setJavaScriptEnabled(true) can expose your app to XSS vulnerabilities if
        // loading untrusted content. Use with caution in production.
        settings.setJavaScriptEnabled(true);
        mWebView.setWebViewClient(new WebViewClient());
        mWebView.loadUrl("file:///android_asset/index.html");

        boolean leakEnabled = getIntent().getBooleanExtra("leak_enabled", false);
        if (leakEnabled) {
            // Deliberate leak: keeping a static reference to the WebView
            sLeakedWebViews.add(mWebView);
        }

        if (getIntent().getBooleanExtra("auto_finish", false)) {
            mWebView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    view.postDelayed(() -> finish(), 1000);
                }
            });
        } else {
            mWebView.setWebViewClient(new WebViewClient());
        }
        mWebView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onDestroy() {
        boolean leakEnabled = getIntent().getBooleanExtra("leak_enabled", false);
        if (!leakEnabled) {
            // Contrast with the leak path: properly clean up the WebView.
            if (mWebView != null) {
                // Remove from parent before destroying to ensure clean detachment
                if (mWebView.getParent() != null) {
                    ((android.view.ViewGroup) mWebView.getParent()).removeView(mWebView);
                }
                mWebView.destroy();
                mWebView = null;
            }
        }
        super.onDestroy();
    }
}
