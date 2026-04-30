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
import android.widget.BaseAdapter
import android.widget.ListView
import android.widget.TextView
import androidx.annotation.Keep

@Keep
class ListViewFactory : LegacyViewFactory {
    override fun create(activity: Activity, parent: ViewGroup): View {
        val listView = ListView(activity)

        val itemHeight = activity.resources.getDimensionPixelSize(R.dimen.scroll_item_height)

        listView.adapter =
            object : BaseAdapter() {
                override fun getCount(): Int = 50

                override fun getItem(position: Int): Any = position

                override fun getItemId(position: Int): Long = position.toLong()

                override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
                    val textView =
                        (convertView as? TextView)
                            ?: TextView(activity).apply {
                                gravity = Gravity.CENTER
                                textSize = 24f
                                setTextColor(Color.BLACK)
                                layoutParams =
                                    ViewGroup.LayoutParams(
                                        ViewGroup.LayoutParams.MATCH_PARENT,
                                        itemHeight,
                                    )
                            }

                    val itemNumber = position + 1
                    textView.text = "Item $itemNumber"

                    // Generate a distinct color
                    val hue =
                        (itemNumber * 137.5f) % 360f // Golden angle approximation for distribution
                    textView.setBackgroundColor(Color.HSVToColor(floatArrayOf(hue, 0.4f, 0.9f)))

                    return textView
                }
            }

        return listView
    }
}
