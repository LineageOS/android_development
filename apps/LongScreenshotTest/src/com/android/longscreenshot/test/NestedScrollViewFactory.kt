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
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.Keep
import androidx.core.widget.NestedScrollView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView

@Keep
class NestedScrollViewFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val nestedScrollView =
            object : NestedScrollView(activity) {
                override fun onNestedPreScroll(
                    target: View,
                    dx: Int,
                    dy: Int,
                    consumed: IntArray,
                    type: Int,
                ) {
                    super.onNestedPreScroll(target, dx, dy, consumed, type)
                    val unconsumedDy = dy - consumed[1]
                    if (unconsumedDy > 0) {
                        val oldScrollY = scrollY
                        scrollBy(0, unconsumedDy)
                        consumed[1] += scrollY - oldScrollY
                    }
                }
            }

        val linearLayout = LinearLayout(activity)
        linearLayout.orientation = LinearLayout.VERTICAL
        linearLayout.layoutParams =
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )

        val displayMetrics = activity.resources.displayMetrics
        val viewportHeight = displayMetrics.heightPixels

        val headerView =
            TextView(activity).apply {
                text = "Header"
                gravity = Gravity.CENTER
                textSize = 32f
                setTextColor(Color.WHITE)
                setBackgroundColor(Color.DKGRAY)
                layoutParams =
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, viewportHeight)
            }

        val recyclerView = RecyclerView(activity)
        recyclerView.layoutParams =
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, viewportHeight)
        recyclerView.layoutManager = LinearLayoutManager(activity)

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        val enableGroupLabeling =
            activity.intent.getBooleanExtra(EXTRA_ENABLE_GROUP_LABELING, false)
        if (enableGroupLabeling) {
            recyclerView.addItemDecoration(StickyHeaderDecoration(headerHeight = 100))
        }

        recyclerView.adapter = SharedRecyclerViewAdapter(itemHeight)

        linearLayout.addView(headerView)
        linearLayout.addView(recyclerView)
        nestedScrollView.addView(linearLayout)

        return nestedScrollView
    }

    companion object {
        const val EXTRA_ENABLE_GROUP_LABELING = "enable_group_labeling"
    }
}
