/*
 * Copyright 2025 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.android.sharetest.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.Flow

@Composable
fun InteractiveShareTestComposable(
    chooserWindowTopOffset: Flow<OffsetInfo>,
    previewCount: Int,
    isChooserRunning: Boolean,
    useRefinement: Boolean,
    addCallerTarget: Boolean,
    modifier: Modifier,
    startCameraApp: () -> Unit,
    launchActivity: () -> Unit,
    launchSelfInSplitScreen: (() -> Unit)?,
    launchDialog: () -> Unit,
    shareText: (String) -> Unit,
    shareImages: (Int) -> Unit,
    updateRefinement: () -> Unit,
    updateCallerTarget: () -> Unit,
    closeChooser: () -> Unit,
    setTargetsEnabled: (Boolean) -> Unit,
) {
    val previewWindowBottom by
        chooserWindowTopOffset.collectAsStateWithLifecycle(OffsetInfo(-1, Color.Red))
    var brush = remember { SolidColor(Color.Red) }

    val density = LocalDensity.current
    var containerTopInWindow by remember { mutableFloatStateOf(0f) }
    val scrollState = rememberScrollState()

    CompositionLocalProvider(
        LocalSpacing provides Spacing(rowSpacing = 5.dp, columnSpacing = 5.dp)
    ) {
        val rowSpacing = LocalSpacing.current.rowSpacing
        Box(modifier = modifier.fillMaxSize()) {
            val isChooserActive = isChooserRunning && previewWindowBottom.offset >= 0
            val maxHeightPx =
                if (isChooserActive) {
                    previewWindowBottom.offset.toFloat() - containerTopInWindow
                } else {
                    -1f
                }

            val maxHeightModifier =
                if (maxHeightPx > 0f) {
                    val maxHeightDp = with(density) { maxHeightPx.toDp() }
                    Modifier.heightIn(max = maxHeightDp)
                } else if (isChooserActive) {
                    Modifier.height(0.dp)
                } else {
                    Modifier
                }

            Column(
                modifier =
                    Modifier.fillMaxWidth()
                        .then(maxHeightModifier)
                        .onGloballyPositioned { coords ->
                            containerTopInWindow = coords.localToWindow(Offset.Zero).y
                        }
                        .verticalScroll(scrollState),
                verticalArrangement = Arrangement.spacedBy(LocalSpacing.current.columnSpacing),
            ) {
                val rowArrangement = Arrangement.spacedBy(rowSpacing)
                Row(horizontalArrangement = rowArrangement) {
                    TextButton(text = "Pick Camera App", onClick = { startCameraApp() })
                    TextButton(text = "Launch Activity", onClick = { launchActivity() })
                }
                Row(horizontalArrangement = rowArrangement) {
                    if (launchSelfInSplitScreen != null) {
                        TextButton(
                            text = "Launch Self in Split-Screen",
                            onClick = { launchSelfInSplitScreen() },
                        )
                    }
                    TextButton(text = "Launch Dialog", onClick = { launchDialog() })
                }
                ShareText(
                    initialText = "A text to share",
                    shareText = shareText,
                    modifier = Modifier.fillMaxWidth().wrapContentHeight(),
                )
                Row(horizontalArrangement = rowArrangement) {
                    if (previewCount > 0) {
                        TextButton(text = "Share One Image", onClick = { shareImages(1) })
                        if (previewCount > 1) {
                            TextButton(text = "Share Two Images", onClick = { shareImages(2) })
                        }
                    }
                }
                Row(horizontalArrangement = rowArrangement) {
                    LabeledCheckbox(
                        isChecked = useRefinement,
                        label = "Use Refinement",
                        onCheckedChange = { updateRefinement() },
                    )
                    LabeledCheckbox(
                        isChecked = addCallerTarget,
                        label = "Add caller target",
                        onCheckedChange = { updateCallerTarget() },
                    )
                }
                if (isChooserRunning) {
                    ChooserActions(
                        closeChooser = closeChooser,
                        setTargetsEnabled = setTargetsEnabled,
                    )
                }
            }

            var windowTop by remember { mutableFloatStateOf(0f) }
            Spacer(
                modifier =
                    Modifier.fillMaxSize()
                        .onGloballyPositioned { coords ->
                            windowTop = coords.localToWindow(Offset.Zero).y
                        }
                        .drawBehind {
                            if (isChooserActive) {
                                val top = previewWindowBottom.offset.toFloat() - windowTop
                                if (brush.value != previewWindowBottom.color) {
                                    brush = SolidColor(previewWindowBottom.color)
                                }
                                drawLine(
                                    brush = brush,
                                    start = Offset(0f, top),
                                    end = Offset(size.width, top),
                                    strokeWidth = 2.dp.toPx(),
                                )
                            }
                        }
            )
        }
    }
}

@Composable
private fun ShareText(initialText: String, shareText: (String) -> Unit, modifier: Modifier) {
    var sharedText by rememberSaveable(Unit) { mutableStateOf(initialText) }
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(LocalSpacing.current.rowSpacing),
    ) {
        TextField(
            value = sharedText,
            modifier = Modifier.weight(1f),
            onValueChange = { sharedText = it },
        )
        TextButton(text = "Share Text", onClick = { shareText(sharedText) })
    }
}

@Composable
private fun ChooserActions(closeChooser: () -> Unit, setTargetsEnabled: (Boolean) -> Unit) {
    var areTargetsEnabled by remember { mutableStateOf(true) }
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(LocalSpacing.current.columnSpacing)) {
        Row(horizontalArrangement = Arrangement.spacedBy(LocalSpacing.current.rowSpacing)) {
            TextButton(text = "Close Chooser", onClick = { closeChooser() })
            TextButton(
                text = if (areTargetsEnabled) "Disable" else "Enable",
                onClick = {
                    areTargetsEnabled = !areTargetsEnabled
                    setTargetsEnabled(areTargetsEnabled)
                },
            )
        }
    }
}
