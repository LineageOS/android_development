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
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView

@Keep
class RecyclerViewGridFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val recyclerView = RecyclerView(activity)

        val layoutManager = GridLayoutManager(activity, 3)

        val enableGroupLabeling =
            activity.intent.getBooleanExtra(EXTRA_ENABLE_GROUP_LABELING, false)
        if (enableGroupLabeling) {
            layoutManager.spanSizeLookup =
                object : GridLayoutManager.SpanSizeLookup() {
                    override fun getSpanSize(position: Int): Int {
                        if (position % 10 == 9) return 3
                        return 1
                    }
                }
            recyclerView.addItemDecoration(StickyHeaderDecoration(headerHeight = 100))
        }

        recyclerView.layoutManager = layoutManager

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        recyclerView.adapter = SharedRecyclerViewAdapter(itemHeight, 100)

        return recyclerView
    }

    companion object {
        const val EXTRA_ENABLE_GROUP_LABELING = "enable_group_labeling"
    }
}
