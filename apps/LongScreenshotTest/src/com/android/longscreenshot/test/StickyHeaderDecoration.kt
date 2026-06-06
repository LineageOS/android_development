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

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.view.View
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView

class StickyHeaderDecoration(private val headerHeight: Int) : RecyclerView.ItemDecoration() {
    private val textPaint =
        Paint().apply {
            color = Color.WHITE
            textSize = 40f
            isAntiAlias = true
            textAlign = Paint.Align.CENTER
        }
    private val bgPaint = Paint().apply { color = Color.DKGRAY }

    override fun getItemOffsets(
        outRect: Rect,
        view: View,
        parent: RecyclerView,
        state: RecyclerView.State,
    ) {
        val position = parent.getChildAdapterPosition(view)
        val spanCount = (parent.layoutManager as? GridLayoutManager)?.spanCount ?: 1
        if (position != RecyclerView.NO_POSITION && position % 10 < spanCount) {
            outRect.top = headerHeight
        }
    }

    override fun onDrawOver(c: Canvas, parent: RecyclerView, state: RecyclerView.State) {
        super.onDrawOver(c, parent, state)

        var stickyHeaderTop = parent.paddingTop.toFloat()
        var currentStickyGroup = -1

        val layoutManager = parent.layoutManager as? LinearLayoutManager ?: return
        val firstVisiblePos = layoutManager.findFirstVisibleItemPosition()
        if (firstVisiblePos == RecyclerView.NO_POSITION) return

        currentStickyGroup = firstVisiblePos / 10

        val spanCount = (parent.layoutManager as? GridLayoutManager)?.spanCount ?: 1

        for (i in 0 until parent.childCount) {
            val child = parent.getChildAt(i)
            val position = parent.getChildAdapterPosition(child)
            if (position == RecyclerView.NO_POSITION) continue

            if (position % 10 == 0) {
                // Determine the correct top for the header.
                // In a grid, we want to look at the top of the item that is actually the highest in
                // the row.
                // Since position % 10 == 0 is the first item in the row, its top is fine.
                val headerTop = (child.top - headerHeight).toFloat()

                if (position / 10 == currentStickyGroup) {
                    // This is the header for the current sticky group.
                    stickyHeaderTop = maxOf(parent.paddingTop.toFloat(), headerTop)
                } else if (position / 10 == currentStickyGroup + 1) {
                    // This is the next group. Check if it pushes the sticky header up.
                    if (headerTop < stickyHeaderTop + headerHeight) {
                        stickyHeaderTop = headerTop - headerHeight
                    }
                    drawHeader(c, parent, headerTop, "Group ${position / 10 + 1}")
                } else {
                    // Other groups just draw inline
                    drawHeader(c, parent, headerTop, "Group ${position / 10 + 1}")
                }
            }
        }

        if (currentStickyGroup != -1) {
            drawHeader(c, parent, stickyHeaderTop, "Group ${currentStickyGroup + 1}")
        }
    }

    private fun drawHeader(c: Canvas, parent: RecyclerView, top: Float, text: String) {
        c.drawRect(
            parent.paddingLeft.toFloat(),
            top,
            (parent.width - parent.paddingRight).toFloat(),
            top + headerHeight.toFloat(),
            bgPaint,
        )
        val textY = top + headerHeight / 2f - (textPaint.descent() + textPaint.ascent()) / 2f
        c.drawText(text, parent.width / 2f, textY, textPaint)
    }
}
