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

package com.android.performance.janktest

import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.core.view.WindowInsetsCompat

class ImeJankActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val root =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams =
                    ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
            }

        // Handle insets manually since we are not using Compose's automated handling
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(
                systemBars.left,
                systemBars.top,
                systemBars.right,
                systemBars.bottom + ime.bottom,
            )
            insets
        }

        // Add animation callback to sync layout with keyboard animation
        val callback =
            object : WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_STOP) {
                override fun onProgress(
                    insets: WindowInsetsCompat,
                    runningAnimations: MutableList<WindowInsetsAnimationCompat>,
                ): WindowInsetsCompat {
                    val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                    val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
                    root.setPadding(
                        systemBars.left,
                        systemBars.top,
                        systemBars.right,
                        systemBars.bottom + ime.bottom,
                    )
                    return insets
                }
            }
        ViewCompat.setWindowInsetsAnimationCallback(root, callback)

        val editText =
            EditText(this).apply {
                hint = "Type here to trigger IME"
                layoutParams =
                    LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                        )
                        .apply { setMargins(48, 48, 48, 48) }
            }
        root.addView(editText)

        val infoText =
            TextView(this).apply {
                text = "Below is an expensive layout that will relayout on IME expansion:"
                layoutParams =
                    LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                        )
                        .apply { setMargins(48, 0, 48, 16) }
            }
        root.addView(infoText)

        val scrollView =
            ScrollView(this).apply {
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            }
        root.addView(scrollView)

        val expensiveLayout =
            ExpensiveLinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams =
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                    )
            }
        scrollView.addView(expensiveLayout)

        // Add many expensive items
        for (i in 0 until 100) {
            expensiveLayout.addView(createExpensiveItem(this, i))
        }

        setContentView(root)
    }

    private fun createExpensiveItem(context: Context, index: Int): View {
        val container =
            LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams =
                    LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                        )
                        .apply { setMargins(16, 8, 16, 8) }
                setBackgroundColor(if (index % 2 == 0) Color.LTGRAY else Color.GRAY)
                setPadding(16, 16, 16, 16)
            }

        // Add nested layers to increase layout complexity
        for (i in 0 until 5) {
            val nested =
                FrameLayout(context).apply {
                    layoutParams =
                        LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT,
                        )
                    setPadding(i * 10, 5, 5, 5)
                }
            val textView =
                TextView(context).apply {
                    text = "Expensive View #$index - Layer $i"
                    setTextColor(Color.WHITE)
                    textSize = 12f
                }
            nested.addView(textView)
            container.addView(nested)
        }

        return container
    }

    /**
     * A custom layout that introduces artificial delay during onLayout/onMeasure to demonstrate
     * jank when IME expands and causes window resize.
     */
    class ExpensiveLinearLayout(context: Context) : LinearLayout(context) {
        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            // Artificial delay to simulate heavy layout calculations
            Thread.sleep(10)
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        }

        override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
            // Artificial delay to simulate heavy layout placement
            Thread.sleep(10)
            super.onLayout(changed, l, t, r, b)
        }
    }
}
