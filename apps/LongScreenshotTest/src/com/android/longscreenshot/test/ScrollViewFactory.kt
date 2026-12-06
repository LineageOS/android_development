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

import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.annotation.Keep

@Keep
class ScrollViewFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val scrollView = ScrollView(activity)

        val linearLayout = LinearLayout(activity)
        linearLayout.orientation = LinearLayout.VERTICAL
        linearLayout.layoutParams =
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        for (i in 1..50) {
            val textView = TextView(activity)
            textView.text = "Item $i"
            textView.gravity = Gravity.CENTER
            textView.textSize = 24f
            textView.setTextColor(Color.BLACK)

            // Generate a distinct color
            val hue = (i * 137.5f) % 360f // Golden angle approximation for distribution
            textView.setBackgroundColor(Color.HSVToColor(floatArrayOf(hue, 0.4f, 0.9f)))

            val params = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, itemHeight)
            textView.layoutParams = params

            linearLayout.addView(textView)
        }

        scrollView.addView(linearLayout)
        return scrollView
    }
}
