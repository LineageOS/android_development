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

import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView

class SharedRecyclerViewAdapter(private val itemHeight: Int, private val itemCount: Int = 50) :
    RecyclerView.Adapter<RecyclerView.ViewHolder>() {
    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val textView =
            TextView(parent.context).apply {
                gravity = Gravity.CENTER
                textSize = 24f
                setTextColor(Color.BLACK)
                layoutParams =
                    RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, itemHeight)
            }
        return object : RecyclerView.ViewHolder(textView) {}
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        val textView = holder.itemView as TextView
        val itemNumber = position + 1
        textView.text = "Item $itemNumber"

        // Generate a distinct color
        val hue = (itemNumber * 137.5f) % 360f // Golden angle approximation for distribution
        textView.setBackgroundColor(Color.HSVToColor(floatArrayOf(hue, 0.4f, 0.9f)))
    }

    override fun getItemCount(): Int = itemCount
}
