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
import android.view.View
import android.view.ViewGroup
import androidx.annotation.Keep
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

@Keep
class PullToRefreshRecyclerViewFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val swipeRefreshLayout = SwipeRefreshLayout(activity)

        val recyclerView = RecyclerView(activity)
        recyclerView.layoutParams =
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        recyclerView.layoutManager = LinearLayoutManager(activity)

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        val enableGroupLabeling =
            activity.intent.getBooleanExtra(EXTRA_ENABLE_GROUP_LABELING, false)
        if (enableGroupLabeling) {
            recyclerView.addItemDecoration(StickyHeaderDecoration(headerHeight = 100))
        }

        recyclerView.adapter = SharedRecyclerViewAdapter(itemHeight)

        swipeRefreshLayout.setOnRefreshListener { swipeRefreshLayout.isRefreshing = false }

        swipeRefreshLayout.addView(recyclerView)
        return swipeRefreshLayout
    }

    companion object {
        const val EXTRA_ENABLE_GROUP_LABELING = "enable_group_labeling"
    }
}
