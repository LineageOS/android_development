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

package com.android.appcompat.test

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

open class TargetActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val orientation =
            intent.getIntExtra("EXTRA_ORIENTATION", ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED)
        if (orientation != ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED) {
            requestedOrientation = orientation
        }

        SizeConstraintMenuActivity.lastLaunchedTaskId = taskId

        setContentView(R.layout.activity_target)

        val textView = findViewById<TextView>(R.id.info_text_view)
        val config = resources.configuration
        val bounds = windowManager.currentWindowMetrics.bounds

        val info = buildString {
            appendLine("Target Activity: ${this@TargetActivity.javaClass.simpleName}")
            appendLine("Task ID: $taskId")
            appendLine()
            appendLine("--- WindowBounds (px) ---")
            appendLine("Bounds: ${bounds.width()}w x ${bounds.height()}h")
            val calculatedAr =
                if (bounds.width() > 0 && bounds.height() > 0) {
                    val w = bounds.width().toFloat()
                    val h = bounds.height().toFloat()
                    if (h > w) h / w else w / h
                } else 0f
            appendLine("Aspect Ratio: ${String.format("%.2f", calculatedAr)}")
            appendLine()
            appendLine("--- Configuration (dp) ---")
            val oriStr =
                when (config.orientation) {
                    Configuration.ORIENTATION_PORTRAIT -> "Portrait"
                    Configuration.ORIENTATION_LANDSCAPE -> "Landscape"
                    else -> "Undefined"
                }
            appendLine("Orientation: $oriStr")
            appendLine(
                "Screen Size: ${config.screenWidthDp}dp (W) x ${config.screenHeightDp}dp (H)"
            )
            appendLine("Smallest Width: ${config.smallestScreenWidthDp}dp")
            appendLine("Density: ${config.densityDpi} dpi")
        }

        textView.text = info

        val btnUndefined = findViewById<Button>(R.id.btn_unspecified)
        val btnPortrait = findViewById<Button>(R.id.btn_portrait)
        val btnLandscape = findViewById<Button>(R.id.btn_landscape)

        fun updateButtons() {
            val current = requestedOrientation
            btnUndefined.isEnabled = current != ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            btnPortrait.isEnabled = current != ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            btnLandscape.isEnabled = current != ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        }

        btnUndefined.setOnClickListener {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            updateButtons()
        }
        btnPortrait.setOnClickListener {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            updateButtons()
        }
        btnLandscape.setOnClickListener {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            updateButtons()
        }

        updateButtons()
    }
}

class TargetResizableNoneUnspecified : TargetActivity()

class TargetResizableNonePortrait : TargetActivity()

class TargetResizableNoneLandscape : TargetActivity()

class TargetResizableMinUnspecified : TargetActivity()

class TargetResizableMinPortrait : TargetActivity()

class TargetResizableMinLandscape : TargetActivity()

class TargetResizableMaxUnspecified : TargetActivity()

class TargetResizableMaxPortrait : TargetActivity()

class TargetResizableMaxLandscape : TargetActivity()

class TargetUnresizableNoneUnspecified : TargetActivity()

class TargetUnresizableNonePortrait : TargetActivity()

class TargetUnresizableNoneLandscape : TargetActivity()

class TargetUnresizableMinUnspecified : TargetActivity()

class TargetUnresizableMinPortrait : TargetActivity()

class TargetUnresizableMinLandscape : TargetActivity()

class TargetUnresizableMaxUnspecified : TargetActivity()

class TargetUnresizableMaxPortrait : TargetActivity()

class TargetUnresizableMaxLandscape : TargetActivity()
