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
import androidx.annotation.Keep
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.res.dimensionResource
import androidx.compose.ui.unit.sp

@Keep
class ComposeColumnFactory : ComposeViewFactory {
    @Composable
    override fun Content(modifier: Modifier) {
        Box(modifier = modifier) { ScrollableColumnContent() }
    }
}

@Composable
internal fun ScrollableColumnContent() {
    val itemHeight = dimensionResource(id = R.dimen.scroll_item_height)
    val scrollState = rememberScrollState()

    Column(modifier = Modifier.fillMaxSize().verticalScroll(scrollState)) {
        for (i in 0 until 50) {
            val itemNumber = i + 1
            val hue = (itemNumber * 137.5f) % 360f
            val backgroundColor = ComposeColor(Color.HSVToColor(floatArrayOf(hue, 0.4f, 0.9f)))

            Box(
                modifier = Modifier.fillMaxWidth().height(itemHeight).background(backgroundColor),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "Item $itemNumber", color = ComposeColor.Black, fontSize = 24.sp)
            }
        }
    }
}
