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

package com.example.android.agenttask

import android.agenticon.AgentTaskEvent
import android.app.Flags
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.provider.Settings
import android.widget.ImageView
import androidx.annotation.DrawableRes
import androidx.compose.animation.graphics.res.animatedVectorResource
import androidx.compose.animation.graphics.res.rememberAnimatedVectorPainter
import androidx.compose.animation.graphics.vector.AnimatedImageVector
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.paint
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat

@Composable
fun AgentTaskDashboard(
    uiState: AgentTaskUiState,
    onRefreshStatus: () -> Unit,
    onToggleAgentTaskActivityEnabled: (enabled: Boolean) -> Unit,
    onSetTask:
        (
            stateConfig: AgentTaskStateConfig,
            eventConfig: AgentTaskEventConfig,
            actionConfig: AgentTaskActionConfig,
            notificationConfig: AgentTaskNotificationConfig,
        ) -> Unit,
    onClearTask: () -> Unit,
    onSendThreeAnimatedIcons: (targetApp: LauncherApp?) -> Unit,
    onSendThreeAnimatedIconsLastInterrupts: (targetApp: LauncherApp?) -> Unit,
    onSendTwoStaticOneAnimatedIcon: (targetApp: LauncherApp?) -> Unit,
    onSendWhisperOverrideKeepQueue: (targetApp: LauncherApp?) -> Unit,
    onSendStateInterruptDuringWhisper: (targetApp: LauncherApp?) -> Unit,
    onTriggerScreenWhisper: (text: String) -> Unit,
) {
    val context = LocalContext.current

    // Configuration state
    var postNotification by remember { mutableStateOf(false) }
    var hideStatusBarIcon by remember { mutableStateOf(false) }
    var hideVisualAlert by remember { mutableStateOf(false) }
    var shouldLoopStateAnimation by remember { mutableStateOf(false) }
    var shouldInterruptPreviousAnimation by remember { mutableStateOf(true) }

    var eventText by remember { mutableStateOf("Running agent task") }
    var whisperText by remember { mutableStateOf("Screen Whisper!") }

    var targetAppExpanded by remember { mutableStateOf(false) }
    var selectedTargetApp by remember { mutableStateOf<LauncherApp?>(null) }
    val availableIcons = remember {
        listOf(
            IconOption(R.drawable.ic_agent_task, "Default", isAnimated = false),
            IconOption(R.drawable.ic_agent_task_done, "Done", isAnimated = false),
            IconOption(R.drawable.ic_agent_task_play, "Play", isAnimated = false),
            IconOption(R.drawable.ic_agent_task_spinning, "Spin (2.5s)", isAnimated = true),
            IconOption(R.drawable.ic_agent_task_pulsing, "Pulse (4s)", isAnimated = true),
            IconOption(R.drawable.ic_agent_task_loading, "Loading (2s, ∞)", isAnimated = true),
            IconOption(R.drawable.ic_agent_task_sun_to_moon, "Sun ➔ Moon", isAnimated = true),
            IconOption(R.drawable.ic_agent_task_moon_to_saturn, "Moon ➔ Saturn", isAnimated = true),
            IconOption(R.drawable.ic_agent_task_saturn_to_star, "Saturn ➔ Star", isAnimated = true),
            IconOption(
                R.drawable.ic_agent_task_spinning_airplane,
                "Spin Plane (5s)",
                isAnimated = true,
            ),
            IconOption(
                R.drawable.ic_animated_raster,
                "Raster (Anim)",
                isAnimated = true,
                isRaster = true,
            ),
            IconOption(
                R.drawable.ic_animated_raster_gif,
                "Raster GIF (Anim)",
                isAnimated = true,
                isRaster = true,
            ),
            IconOption(
                R.drawable.ic_static_raster,
                "Raster (Static)",
                isAnimated = false,
                isRaster = true,
            ),
            IconOption(
                R.drawable.ic_static_raster_nine,
                "9-Patch (Static)",
                isAnimated = false,
                is9Patch = true,
            ),
        )
    }
    var selectedIconOption by remember { mutableStateOf(availableIcons[0]) }

    val availableBackgrounds = remember {
        listOf(
            BackgroundOption(null, "Default (Null)"),
            BackgroundOption(
                R.drawable.bg_pill_animated_rainbow,
                "Rainbow (AVD)",
                isAnimated = true,
                selectedTextColor = Color.White,
            ),
            BackgroundOption(
                R.drawable.bg_material_theme_accent,
                "System Accent",
                isAnimated = false,
                selectedTextColor = Color.Black,
            ),
            BackgroundOption(
                R.drawable.bg_material_theme_system_tokens,
                "Theme Colors v1",
                isAnimated = false,
                selectedTextColor = Color.White,
            ),
            BackgroundOption(
                R.drawable.bg_material_theme_attr_tokens,
                "Theme Colors v2",
                isAnimated = false,
                selectedTextColor = Color.White,
            ),
            BackgroundOption(
                R.drawable.bg_material_theme_animated,
                "Theme Colors (Anim)",
                isAnimated = true,
                selectedTextColor = Color.White,
            ),
            BackgroundOption(
                R.drawable.bg_tall_stripes,
                "Tall Stripes",
                isAnimated = false,
                selectedTextColor = Color.Black,
            ),
            BackgroundOption(
                R.drawable.bg_raster_frame2,
                "Light Yellow",
                isAnimated = false,
                selectedTextColor = Color.Black,
            ),
            BackgroundOption(
                R.drawable.bg_animated_raster,
                "Raster (Anim)",
                isAnimated = true,
                isRaster = true,
                selectedTextColor = Color.Black,
            ),
            BackgroundOption(
                R.drawable.bg_animated_raster_gif,
                "Raster GIF (Anim)",
                isAnimated = true,
                isRaster = true,
                selectedTextColor = Color.Black,
            ),
            BackgroundOption(
                R.drawable.bg_static_raster,
                "Raster (Static)",
                isAnimated = false,
                isRaster = true,
                selectedTextColor = Color.White,
            ),
            BackgroundOption(
                R.drawable.bg_static_raster_nine,
                "9-Patch (Static)",
                isAnimated = false,
                is9Patch = true,
                selectedTextColor = Color.White,
            ),
        )
    }
    var selectedBackgroundOption by remember { mutableStateOf(availableBackgrounds[0]) }

    var selectionTrigger by remember { mutableStateOf(0) }
    var setPendingIntent by remember { mutableStateOf(true) }

    var selectedLeadingIconResIds by remember { mutableStateOf<List<Int>>(emptyList()) }
    var selectedTrailingIconResIds by remember { mutableStateOf<List<Int>>(emptyList()) }
    var advancedIconsExpanded by remember { mutableStateOf(false) }

    // Trigger initial status checks
    LaunchedEffect(Unit) { onRefreshStatus() }

    Column(
        modifier =
            Modifier.fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        verticalArrangement = Arrangement.Top,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {

        // Title
        Text(
            text = "Agent Task Compose Dashboard",
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(bottom = 24.dp),
        )

        // Status section
        Column(
            modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StatusText(label = "isAgentTaskFeatureSupported", value = uiState.isFeatureSupported)
            StatusText(label = "canSetAgentTask", value = uiState.canSetTask)
            StatusText(
                label = "isAgentTaskActivityEnabled",
                value = uiState.isAgentTaskActivityEnabled,
            )
            StatusText(label = "isUnderstanderEnabled", value = uiState.isUnderstanderEnabled)
        }

        val stateConfig =
            AgentTaskStateConfig(
                enabled = true,
                iconResId = selectedIconOption.resId,
                shouldLoopAnimation = shouldLoopStateAnimation,
                shouldInterruptPreviousAnimation = shouldInterruptPreviousAnimation,
            )
        val eventConfig =
            AgentTaskEventConfig(
                enabled = true,
                text = eventText,
                backgroundResId = selectedBackgroundOption.resId,
                backgroundLoggingLabel = selectedBackgroundOption.label,
                leadingIconResIds = selectedLeadingIconResIds,
                trailingIconResIds = selectedTrailingIconResIds,
            )
        val actionConfig =
            AgentTaskActionConfig(
                targetApp = selectedTargetApp,
                setPendingIntent = setPendingIntent,
            )
        val notificationConfig =
            AgentTaskNotificationConfig(
                postNotification = postNotification,
                hideStatusBarIcon = hideStatusBarIcon,
                hideVisualAlert = hideVisualAlert,
            )

        // Action Buttons Row 1: State Only | Event Only
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Button(
                onClick = {
                    onSetTask(
                        stateConfig,
                        eventConfig.copy(enabled = false),
                        actionConfig,
                        notificationConfig,
                    )
                },
                modifier = Modifier.weight(1f),
            ) {
                Text(text = "Set State Only")
            }
            Spacer(modifier = Modifier.width(16.dp))
            Button(
                onClick = {
                    onSetTask(
                        stateConfig.copy(enabled = false),
                        eventConfig,
                        actionConfig,
                        notificationConfig,
                    )
                },
                modifier = Modifier.weight(1f),
            ) {
                Text(text = "Set Event Only")
            }
        }

        // Action Buttons Row 2: State & Event | Clear
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Button(
                onClick = { onSetTask(stateConfig, eventConfig, actionConfig, notificationConfig) },
                modifier = Modifier.weight(1f),
            ) {
                Text(text = "Set State & Event")
            }
            Spacer(modifier = Modifier.width(16.dp))
            Button(
                onClick = onClearTask,
                modifier = Modifier.weight(1f),
                colors =
                    ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
            ) {
                Text(text = "Clear Task")
            }
        }

        // Post Notification Checkbox
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth()
                    .clickable { postNotification = !postNotification }
                    .padding(bottom = 16.dp),
        ) {
            Checkbox(checked = postNotification, onCheckedChange = { postNotification = it })
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Also post notification (enable notif permission in settings)")
        }

        if (postNotification) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier =
                    Modifier.fillMaxWidth()
                        .clickable { hideStatusBarIcon = !hideStatusBarIcon }
                        .padding(start = 16.dp, bottom = 16.dp),
            ) {
                Checkbox(checked = hideStatusBarIcon, onCheckedChange = { hideStatusBarIcon = it })
                Spacer(modifier = Modifier.width(8.dp))
                Text(text = "Hide status bar icon")
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier =
                    Modifier.fillMaxWidth()
                        .clickable { hideVisualAlert = !hideVisualAlert }
                        .padding(start = 16.dp, bottom = 16.dp),
            ) {
                Checkbox(checked = hideVisualAlert, onCheckedChange = { hideVisualAlert = it })
                Spacer(modifier = Modifier.width(8.dp))
                Text(text = "Hide visual alert (no heads-up notification)")
            }
        }

        Text(
            text = "Select Icon:",
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.align(Alignment.Start).padding(bottom = 8.dp),
        )

        FlowRow(
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            availableIcons.forEach { option ->
                val isSelected = selectedIconOption == option
                val key = if (isSelected) selectionTrigger else 0
                key(option, key) {
                    var atEnd by remember { mutableStateOf(false) }
                    LaunchedEffect(isSelected) { atEnd = isSelected }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier =
                            Modifier.clickable {
                                    if (selectedIconOption == option) {
                                        selectionTrigger++
                                    } else {
                                        selectedIconOption = option
                                        selectionTrigger = 0
                                    }
                                }
                                .border(
                                    width = if (isSelected) 2.dp else 1.dp,
                                    color =
                                        if (isSelected) MaterialTheme.colorScheme.primary
                                        else Color.Gray,
                                    shape = RoundedCornerShape(8.dp),
                                )
                                .padding(8.dp),
                    ) {
                        AssetIcon(
                            option = option,
                            isSelected = isSelected,
                            atEnd = atEnd,
                            modifier = Modifier.size(24.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = option.label,
                            color =
                                if (isSelected) MaterialTheme.colorScheme.primary else Color.Gray,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                }
            }
        }

        // shouldLoopAnimation checkbox
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth().clickable {
                    shouldLoopStateAnimation = !shouldLoopStateAnimation
                },
        ) {
            Checkbox(
                checked = shouldLoopStateAnimation,
                onCheckedChange = { shouldLoopStateAnimation = it },
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Loop state animation")
        }

        // shouldInterruptPreviousAnimation checkbox
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth().clickable {
                    shouldInterruptPreviousAnimation = !shouldInterruptPreviousAnimation
                },
        ) {
            Checkbox(
                checked = shouldInterruptPreviousAnimation,
                onCheckedChange = { shouldInterruptPreviousAnimation = it },
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Should interrupt state animation")
        }

        Spacer(modifier = Modifier.size(16.dp))

        // Event configuration section
        Text(
            text = "Set Event Text:",
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            modifier = Modifier.align(Alignment.Start).padding(bottom = 8.dp),
        )

        TextField(
            value = eventText,
            onValueChange = { eventText = it },
            label = { Text("Event Text") },
            modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
        )

        Text(
            text = "Select Event Background:",
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.align(Alignment.Start).padding(bottom = 8.dp),
        )

        FlowRow(
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            availableBackgrounds.forEach { option ->
                val isSelected = selectedBackgroundOption == option
                key(option) {
                    var atEnd by remember { mutableStateOf(false) }
                    LaunchedEffect(isSelected) { atEnd = isSelected }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier =
                            Modifier.clickable { selectedBackgroundOption = option }
                                .assetBackground(context, option, atEnd)
                                .border(
                                    width = if (isSelected) 2.dp else 1.dp,
                                    color =
                                        if (isSelected) MaterialTheme.colorScheme.primary
                                        else Color.Gray,
                                    shape = RoundedCornerShape(8.dp),
                                )
                                .padding(8.dp),
                    ) {
                        val textColor =
                            if (isSelected) {
                                if (option.selectedTextColor != Color.Unspecified) {
                                    option.selectedTextColor
                                } else {
                                    MaterialTheme.colorScheme.primary
                                }
                            } else {
                                if (option.selectedTextColor != Color.Unspecified) {
                                    option.selectedTextColor.copy(alpha = 0.6f)
                                } else {
                                    Color.Gray
                                }
                            }
                        Text(
                            text = option.label,
                            color = textColor,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.size(16.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth()
                    .clickable { advancedIconsExpanded = !advancedIconsExpanded }
                    .padding(bottom = 8.dp),
        ) {
            Text(
                text = "Advanced Event Icons",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                modifier = Modifier.weight(1f),
            )
            Text(
                if (advancedIconsExpanded) "Hide" else "Show",
                color = MaterialTheme.colorScheme.primary,
            )
        }

        if (advancedIconsExpanded) {
            val maxLeading = remember {
                if (Flags.statusBarAgentIcon()) {
                    AgentTaskEvent.getMaxAllowedLeadingIcons()
                } else {
                    0
                }
            }
            val maxTrailing = remember {
                if (Flags.statusBarAgentIcon()) {
                    AgentTaskEvent.getMaxAllowedTrailingIcons()
                } else {
                    0
                }
            }

            Column(
                modifier =
                    Modifier.fillMaxWidth()
                        .padding(bottom = 16.dp, start = 8.dp, end = 8.dp)
                        .border(
                            1.dp,
                            MaterialTheme.colorScheme.outlineVariant,
                            RoundedCornerShape(8.dp),
                        )
                        .padding(8.dp)
            ) {
                Text(
                    "Leading Icons (${selectedLeadingIconResIds.size}/$maxLeading)",
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(bottom = 4.dp),
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
                ) {
                    availableIcons.forEach { option ->
                        val count = selectedLeadingIconResIds.count { it == option.resId }
                        Box(
                            modifier =
                                Modifier.clickable {
                                        if (count > 0) {
                                            val newList = selectedLeadingIconResIds.toMutableList()
                                            newList.remove(option.resId)
                                            selectedLeadingIconResIds = newList
                                        } else if (selectedLeadingIconResIds.size < maxLeading) {
                                            selectedLeadingIconResIds =
                                                selectedLeadingIconResIds + option.resId
                                        }
                                    }
                                    .border(
                                        width = if (count > 0) 2.dp else 1.dp,
                                        color =
                                            if (count > 0) MaterialTheme.colorScheme.primary
                                            else Color.Gray,
                                        shape = RoundedCornerShape(8.dp),
                                    )
                                    .padding(8.dp)
                        ) {
                            AssetIcon(
                                option = option,
                                isSelected = count > 0,
                                atEnd = false,
                                modifier = Modifier.size(24.dp),
                            )
                        }
                    }
                }

                Text(
                    "Trailing Icons (${selectedTrailingIconResIds.size}/$maxTrailing)",
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(bottom = 4.dp),
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    availableIcons.forEach { option ->
                        val count = selectedTrailingIconResIds.count { it == option.resId }
                        Box(
                            modifier =
                                Modifier.clickable {
                                        if (count > 0) {
                                            val newList = selectedTrailingIconResIds.toMutableList()
                                            newList.remove(option.resId)
                                            selectedTrailingIconResIds = newList
                                        } else if (selectedTrailingIconResIds.size < maxTrailing) {
                                            selectedTrailingIconResIds =
                                                selectedTrailingIconResIds + option.resId
                                        }
                                    }
                                    .border(
                                        width = if (count > 0) 2.dp else 1.dp,
                                        color =
                                            if (count > 0) MaterialTheme.colorScheme.primary
                                            else Color.Gray,
                                        shape = RoundedCornerShape(8.dp),
                                    )
                                    .padding(8.dp)
                        ) {
                            AssetIcon(
                                option = option,
                                isSelected = count > 0,
                                atEnd = false,
                                modifier = Modifier.size(24.dp),
                            )
                        }
                    }
                }

                Button(
                    onClick = {
                        selectedLeadingIconResIds = emptyList()
                        selectedTrailingIconResIds = emptyList()
                    },
                    modifier = Modifier.align(Alignment.End).padding(top = 8.dp),
                ) {
                    Text("Clear Selection")
                }
            }
        }

        Text(
            text = "Select Click Action Target:",
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.align(Alignment.Start).padding(bottom = 8.dp),
        )

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        ) {
            Checkbox(checked = setPendingIntent, onCheckedChange = { setPendingIntent = it })
            Text(text = "Set PendingIntent")
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
        ) {
            Box {
                Button(onClick = { targetAppExpanded = true }) {
                    val bitmap = selectedTargetApp?.icon?.loadDrawable(context)?.toImageBitmap()
                    if (bitmap != null) {
                        Image(
                            bitmap = bitmap,
                            contentDescription = null,
                            modifier = Modifier.size(24.dp),
                        )
                    } else {
                        Icon(
                            painter = painterResource(id = R.drawable.ic_agent_task),
                            contentDescription = null,
                            modifier = Modifier.size(24.dp),
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(text = selectedTargetApp?.label ?: "Self (Default)")
                }
                DropdownMenu(
                    expanded = targetAppExpanded,
                    onDismissRequest = { targetAppExpanded = false },
                    modifier = Modifier.heightIn(max = 240.dp),
                ) {
                    DropdownMenuItem(
                        text = { Text("Self (Default)") },
                        leadingIcon = {
                            Icon(
                                painter = painterResource(id = R.drawable.ic_agent_task),
                                contentDescription = null,
                                modifier = Modifier.size(24.dp),
                            )
                        },
                        onClick = {
                            selectedTargetApp = null
                            targetAppExpanded = false
                        },
                    )
                    uiState.launcherApps.forEach { app ->
                        DropdownMenuItem(
                            text = { Text(app.label) },
                            leadingIcon = {
                                val bitmap = app.icon?.loadDrawable(context)?.toImageBitmap()
                                if (bitmap != null) {
                                    Image(
                                        bitmap = bitmap,
                                        contentDescription = null,
                                        modifier = Modifier.size(24.dp),
                                    )
                                } else {
                                    Icon(
                                        painter = painterResource(id = R.drawable.ic_agent_task),
                                        contentDescription = null,
                                        modifier = Modifier.size(24.dp),
                                    )
                                }
                            },
                            onClick = {
                                selectedTargetApp = app
                                targetAppExpanded = false
                            },
                        )
                    }
                }
            }
        }

        // Action Buttons Row 3: Send 3 Animated Icons
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Button(
                onClick = { onSendThreeAnimatedIcons(selectedTargetApp) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(text = "Send 3 Animated Icons In A Row")
            }
        }

        // Action Buttons Row 4: 3 animated icons, last one interrupts
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Button(
                onClick = { onSendThreeAnimatedIconsLastInterrupts(selectedTargetApp) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(text = "3 animated icons, last one interrupts")
            }
        }

        // Action Buttons Row 5: Send 2 Static 1 Animated
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Button(
                onClick = { onSendTwoStaticOneAnimatedIcon(selectedTargetApp) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(text = "Send 2 Static, 1 Animated Icon")
            }
        }

        // Action Buttons Row 6: Override Whisper Keep animated state icon queue
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Button(
                onClick = { onSendWhisperOverrideKeepQueue(selectedTargetApp) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(text = "Override Whisper (Keep animated state icon queue)")
            }
        }

        // Action Buttons Row 7: State Interrupt During Whisper
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            Button(
                onClick = { onSendStateInterruptDuringWhisper(selectedTargetApp) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(text = "State Interrupt during Whisper")
            }
        }

        // Refresh button
        Button(
            onClick = onRefreshStatus,
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
        ) {
            Text(text = "Refresh Status Indicators")
        }

        // Toggle AGENT_TASK_MAIN Activity enabled
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth()
                    .clickable {
                        onToggleAgentTaskActivityEnabled(!uiState.isAgentTaskActivityEnabled)
                    }
                    .padding(bottom = 24.dp),
        ) {
            Switch(
                checked = uiState.isAgentTaskActivityEnabled,
                onCheckedChange = { onToggleAgentTaskActivityEnabled(it) },
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Activity Enabled")
        }

        // Screen Whisper section
        Text(
            text = "Screen Whisper",
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            modifier = Modifier.align(Alignment.Start).padding(bottom = 8.dp),
        )

        TextField(
            value = whisperText,
            onValueChange = { whisperText = it },
            label = { Text("Whisper Text") },
            modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
        )

        Button(
            onClick = { onTriggerScreenWhisper(whisperText) },
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
        ) {
            Text(text = "Trigger Screen Whisper")
        }

        // Operation Outcome Card
        OperationOutcomeCard(outcome = uiState.lastOperationOutcome)

        Spacer(modifier = Modifier.size(24.dp))
        Button(
            onClick = { context.startActivity(DashboardIntents.getHighlightSettingsIntent()) },
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            colors =
                ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
        ) {
            Icon(
                painter = painterResource(id = R.drawable.ic_agent_task_play),
                contentDescription = null,
                modifier = Modifier.size(24.dp),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Open Settings", fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }

        Button(
            onClick = { context.startActivity(DashboardIntents.getAssistantSettingsIntent()) },
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
            colors =
                ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
        ) {
            Icon(
                painter = painterResource(id = R.drawable.ic_agent_task_play),
                contentDescription = null,
                modifier = Modifier.size(24.dp),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = "Open Assistant Settings", fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }
    }
}

object DashboardIntents {
    fun getHighlightSettingsIntent(): Intent {
        val args =
            Bundle().apply { putString(":settings:fragment_args_key", "status_bar_agent_icon") }
        return Intent("android.settings.STATUS_BAR_SETTINGS")
            .putExtra(":settings:show_fragment_args", args)
            .putExtra(":settings:fragment_args_key", "status_bar_agent_icon")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    fun getAssistantSettingsIntent(): Intent {
        return Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}

@Composable
private fun OperationOutcomeCard(outcome: OperationOutcome) {
    Column(
        modifier =
            Modifier.fillMaxWidth()
                .heightIn(min = 50.dp)
                .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(8.dp))
                .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = "Last Operation Outcome",
            fontWeight = FontWeight.Bold,
            fontSize = 15.sp,
            color = MaterialTheme.colorScheme.primary,
        )

        outcome.requestSummary?.let {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(text = "Requested:", modifier = Modifier.padding(end = 8.dp))
                Text(
                    text = it,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.End,
                )
            }
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(text = "Status:")
            Text(
                text = outcome.status.displayString,
                fontWeight = FontWeight.Bold,
                color =
                    when (outcome.status) {
                        OperationStatus.SUCCESS -> SuccessColor
                        OperationStatus.ERROR -> MaterialTheme.colorScheme.error
                        OperationStatus.IN_PROGRESS -> MaterialTheme.colorScheme.tertiary
                        OperationStatus.IDLE -> MaterialTheme.colorScheme.outline
                    },
            )
        }

        if (outcome.status == OperationStatus.SUCCESS) {
            outcome.stateChanged?.let {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(text = "State Changed:")
                    Text(text = if (it) "YES" else "NO", fontWeight = FontWeight.Bold)
                }
            }
            outcome.eventShown?.let {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(text = "Event Shown:")
                    Text(text = if (it) "YES" else "NO", fontWeight = FontWeight.Bold)
                }
            }
            outcome.bounds?.let {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(text = "Icon Bounds:")
                    Text(
                        text = "[${it.left}, ${it.top} - ${it.right}, ${it.bottom}]",
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }

        if (outcome.status == OperationStatus.ERROR && outcome.errorMessage != null) {
            Text(
                text = "Error Message: ${outcome.errorMessage}",
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        if (outcome.timestamp.isNotEmpty()) {
            Text(
                text = "Last updated: ${outcome.timestamp}",
                color = MaterialTheme.colorScheme.outline,
                fontSize = 11.sp,
                modifier = Modifier.align(Alignment.End),
            )
        }
    }
}

@Composable
private fun StatusText(label: String, value: Boolean?) {
    val statusString =
        when (value) {
            true -> "TRUE (Enabled)"
            false -> "FALSE (Disabled)"
            null -> "Checking..."
        }
    val color =
        when (value) {
            true -> SuccessColor
            false -> MaterialTheme.colorScheme.error
            null -> MaterialTheme.colorScheme.outline
        }

    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(text = "$label:", fontWeight = FontWeight.SemiBold)
        Text(text = statusString, color = color, fontWeight = FontWeight.Bold)
    }
}

private val SuccessColor: Color
    @Composable
    @ReadOnlyComposable
    get() = if (isSystemInDarkTheme()) Color(0xFF81C784) else Color(0xFF007F00)

private fun Modifier.draw9Patch(context: Context, @DrawableRes ninePatchRes: Int) =
    this.drawWithCache {
        val drawable = ContextCompat.getDrawable(context, ninePatchRes)
        onDrawBehind {
            drawable?.let { ninePatch ->
                ninePatch.bounds = Rect(0, 0, size.width.toInt(), size.height.toInt())
                drawIntoCanvas { canvas -> ninePatch.draw(canvas.nativeCanvas) }
            }
        }
    }

private interface AssetOption {
    val resId: Int?
    val label: String
    val isAnimated: Boolean
    val isRaster: Boolean
    val is9Patch: Boolean
}

private data class IconOption(
    override val resId: Int,
    override val label: String,
    override val isAnimated: Boolean = false,
    override val isRaster: Boolean = false,
    override val is9Patch: Boolean = false,
) : AssetOption

private data class BackgroundOption(
    override val resId: Int?,
    override val label: String,
    override val isAnimated: Boolean = false,
    override val isRaster: Boolean = false,
    override val is9Patch: Boolean = false,
    val selectedTextColor: Color = Color.Unspecified,
) : AssetOption

@Composable
private fun AssetIcon(
    option: IconOption,
    isSelected: Boolean,
    atEnd: Boolean,
    modifier: Modifier = Modifier,
    context: Context = LocalContext.current,
) {
    val tint = if (isSelected) MaterialTheme.colorScheme.primary else Color.Gray
    when {
        option.isAnimated && !option.isRaster -> {
            val image = AnimatedImageVector.animatedVectorResource(id = option.resId)
            val painter = rememberAnimatedVectorPainter(animatedImageVector = image, atEnd = atEnd)
            Icon(
                painter = painter,
                contentDescription = option.label,
                modifier = modifier,
                tint = tint,
            )
        }
        option.isAnimated && option.isRaster -> {
            AndroidView(
                factory = { ctx ->
                    ImageView(ctx).apply {
                        val drawable = ctx.getDrawable(option.resId)
                        setImageDrawable(drawable)
                        (drawable as? android.graphics.drawable.Animatable)?.start()
                    }
                },
                modifier = modifier,
            )
        }
        option.is9Patch -> {
            Spacer(modifier.draw9Patch(context, option.resId))
        }
        else -> {
            Icon(
                painter = painterResource(id = option.resId),
                contentDescription = option.label,
                modifier = modifier,
                tint = if (option.isRaster) Color.Unspecified else tint,
            )
        }
    }
}

@Composable
private fun Modifier.assetBackground(
    context: Context,
    option: BackgroundOption,
    atEnd: Boolean,
): Modifier {
    val resId = option.resId ?: return this
    val clipModifier = this.clip(RoundedCornerShape(8.dp))
    return when {
        option.isAnimated && !option.isRaster -> {
            val image = AnimatedImageVector.animatedVectorResource(id = resId)
            val painter = rememberAnimatedVectorPainter(animatedImageVector = image, atEnd = atEnd)
            clipModifier.paint(painter, contentScale = ContentScale.Fit)
        }
        option.isRaster && option.isAnimated -> {
            val drawable = remember(resId) { context.getDrawable(resId) }
            val bitmap = remember(drawable) { drawable?.toImageBitmap() }
            if (bitmap != null) {
                clipModifier.paint(BitmapPainter(bitmap), contentScale = ContentScale.Crop)
            } else {
                this
            }
        }
        option.is9Patch -> {
            clipModifier.draw9Patch(context, resId)
        }
        else -> {
            clipModifier.paint(
                painterResource(id = resId),
                contentScale = if (option.isRaster) ContentScale.Crop else ContentScale.Fit,
            )
        }
    }
}

private fun Drawable.toImageBitmap(): ImageBitmap {
    if (this is BitmapDrawable) {
        return bitmap.asImageBitmap()
    }
    val bitmap =
        Bitmap.createBitmap(
            intrinsicWidth.coerceAtLeast(1),
            intrinsicHeight.coerceAtLeast(1),
            Bitmap.Config.ARGB_8888,
        )
    val canvas = Canvas(bitmap)
    setBounds(0, 0, canvas.width, canvas.height)
    draw(canvas)
    return bitmap.asImageBitmap()
}
