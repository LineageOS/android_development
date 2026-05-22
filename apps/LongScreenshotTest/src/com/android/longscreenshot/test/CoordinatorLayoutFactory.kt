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
import android.widget.TextView
import androidx.annotation.Keep
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.appbar.AppBarLayout
import com.google.android.material.appbar.CollapsingToolbarLayout

@Keep
class CoordinatorLayoutFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val coordinatorLayout = CoordinatorLayout(activity)

        val appBarLayout = AppBarLayout(activity)
        appBarLayout.layoutParams =
            CoordinatorLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (activity.resources.displayMetrics.heightPixels * 0.4)
                    .toInt(), // Take 40% of screen height
            )

        val collapsingToolbarLayout = CollapsingToolbarLayout(activity)
        val collapsingLayoutParams =
            AppBarLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        collapsingLayoutParams.scrollFlags =
            AppBarLayout.LayoutParams.SCROLL_FLAG_SCROLL or
                AppBarLayout.LayoutParams.SCROLL_FLAG_EXIT_UNTIL_COLLAPSED
        collapsingToolbarLayout.layoutParams = collapsingLayoutParams
        collapsingToolbarLayout.setContentScrimColor(Color.DKGRAY)

        val headerView =
            TextView(activity).apply {
                text = "Header"
                gravity = Gravity.CENTER
                textSize = 32f
                setTextColor(Color.WHITE)
                setBackgroundColor(Color.GRAY)
                layoutParams =
                    CollapsingToolbarLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        .apply {
                            collapseMode =
                                CollapsingToolbarLayout.LayoutParams.COLLAPSE_MODE_PARALLAX
                        }
            }

        collapsingToolbarLayout.addView(headerView)
        appBarLayout.addView(collapsingToolbarLayout)

        val recyclerView = RecyclerView(activity)
        val recyclerLayoutParams =
            CoordinatorLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        recyclerLayoutParams.behavior = AppBarLayout.ScrollingViewBehavior()
        recyclerView.layoutParams = recyclerLayoutParams
        recyclerView.layoutManager = LinearLayoutManager(activity)

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        val enableGroupLabeling =
            activity.intent.getBooleanExtra(EXTRA_ENABLE_GROUP_LABELING, false)
        if (enableGroupLabeling) {
            recyclerView.addItemDecoration(StickyHeaderDecoration(headerHeight = 100))
        }

        recyclerView.adapter = SharedRecyclerViewAdapter(itemHeight, 50)

        coordinatorLayout.addView(appBarLayout)
        coordinatorLayout.addView(recyclerView)

        return coordinatorLayout
    }

    companion object {
        const val EXTRA_ENABLE_GROUP_LABELING = "enable_group_labeling"
    }
}
