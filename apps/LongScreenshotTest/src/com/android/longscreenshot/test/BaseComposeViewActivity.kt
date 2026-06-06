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
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity

class BaseComposeViewActivity : ComponentActivity() {
    companion object {
        private const val TAG = "BaseComposeViewActivity"
        const val EXTRA_PADDING_RECT = "padding_rect"
    }

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val paddingRect =
            intent.getParcelableExtra(EXTRA_PADDING_RECT, Rect::class.java) ?: Rect(0, 0, 0, 0)

        val activityInfo =
            packageManager.getActivityInfo(componentName, PackageManager.GET_META_DATA)
        val uiType = activityInfo.metaData?.getString(Constants.METADATA_UI_TYPE)

        var factory: ComposeViewFactory? = null

        if (uiType != null) {
            try {
                val factoryClass = Class.forName(uiType)
                factory = factoryClass.getDeclaredConstructor().newInstance() as ComposeViewFactory
            } catch (e: Exception) {
                Log.e(TAG, "Failed to instantiate ComposeViewFactory for uiType: $uiType", e)
            }
        }

        setContent {
            MaterialTheme {
                val density = LocalDensity.current
                val leftPadding = with(density) { paddingRect.left.toDp() }
                val topPadding = with(density) { paddingRect.top.toDp() }
                val rightPadding = with(density) { paddingRect.right.toDp() }
                val bottomPadding = with(density) { paddingRect.bottom.toDp() }

                Surface(
                    modifier =
                        Modifier.fillMaxSize()
                            .systemBarsPadding()
                            .padding(
                                start = leftPadding,
                                top = topPadding,
                                end = rightPadding,
                                bottom = bottomPadding,
                            ),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    factory?.Content(modifier = Modifier.fillMaxSize())
                }
            }
        }
    }
}
