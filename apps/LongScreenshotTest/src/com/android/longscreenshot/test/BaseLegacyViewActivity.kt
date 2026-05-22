/*
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.android.longscreenshot.test

import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Bundle
import android.util.Log
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class BaseLegacyViewActivity : ComponentActivity() {
    companion object {
        private const val TAG = "BaseLegacyViewActivity"
        const val EXTRA_PADDING_RECT = "padding_rect"
    }

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val paddingRect =
            intent.getParcelableExtra(EXTRA_PADDING_RECT, Rect::class.java) ?: Rect(0, 0, 0, 0)

        val frameLayout = FrameLayout(this)
        frameLayout.layoutParams =
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        frameLayout.setPadding(
            paddingRect.left,
            paddingRect.top,
            paddingRect.right,
            paddingRect.bottom,
        )

        val activityInfo =
            packageManager.getActivityInfo(componentName, PackageManager.GET_META_DATA)
        val uiType = activityInfo.metaData?.getString(Constants.METADATA_UI_TYPE)

        if (uiType != null) {
            try {
                val factoryClass = Class.forName(uiType)
                val factory =
                    factoryClass.getDeclaredConstructor().newInstance() as LegacyViewFactory
                val view = factory.create(this, frameLayout)
                frameLayout.addView(view)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to instantiate LegacyViewFactory for uiType: $uiType", e)
            }
        } else {}

        setContentView(frameLayout)

        ViewCompat.setOnApplyWindowInsetsListener(frameLayout) { view, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(
                paddingRect.left + systemBars.left,
                paddingRect.top + systemBars.top,
                paddingRect.right + systemBars.right,
                paddingRect.bottom + systemBars.bottom,
            )
            insets
        }
    }
}
