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
import android.agenticon.AgentTaskOutcome
import android.agenticon.AgentTaskState
import android.agenticon.AgentTaskUpdate
import android.app.Notification
import android.app.PendingIntent
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.graphics.drawable.Icon
import android.os.OutcomeReceiver
import android.text.TextUtils
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.Executor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Associated outcome status with their text representation. */
enum class OperationStatus(val displayString: String) {
    IDLE("Idle"),
    IN_PROGRESS("In Progress"),
    SUCCESS("Success"),
    ERROR("Error"),
}

/** Structured state class representing the outcome of the last API operation on screen. */
data class OperationOutcome(
    val status: OperationStatus = OperationStatus.IDLE,
    val errorMessage: String? = null,
    val stateChanged: Boolean? = null,
    val eventShown: Boolean? = null,
    val timestamp: String = "",
    val requestSummary: String? = null,
    val bounds: Rect? = null,
)

data class LauncherApp(
    val packageName: String,
    val activityName: String,
    val label: String,
    val icon: Icon? = null,
)

/** Groups all UI states into a single data class for better maintainability. */
data class AgentTaskUiState(
    val isFeatureSupported: Boolean? = null,
    val canSetTask: Boolean? = null,
    val isAgentTaskActivityEnabled: Boolean = true,
    val isUnderstanderEnabled: Boolean = false,
    val lastOperationOutcome: OperationOutcome = OperationOutcome(),
    val launcherApps: List<LauncherApp> = emptyList(),
)

/** Configuration for setting the agent task state. */
data class AgentTaskStateConfig(
    val enabled: Boolean = true,
    val iconResId: Int = R.drawable.ic_agent_task,
    val shouldLoopAnimation: Boolean = false,
    val shouldInterruptPreviousAnimation: Boolean = true,
)

/** Configuration for setting the agent task event. */
data class AgentTaskEventConfig(
    val enabled: Boolean = false,
    val text: String = "",
    val backgroundResId: Int? = null,
    val leadingIconResIds: List<Int> = emptyList(),
    val trailingIconResIds: List<Int> = emptyList(),
)

/** Configuration for notification and visual alert flags when setting an agent task. */
data class AgentTaskNotificationConfig(
    val postNotification: Boolean = false,
    val hideStatusBarIcon: Boolean = false,
    val hideVisualAlert: Boolean = false,
)

/** Configuration for the target action or app when interacting with the agent task. */
data class AgentTaskActionConfig(
    val targetApp: LauncherApp? = null,
    val setPendingIntent: Boolean = true,
)

/**
 * Controller handling the business logic for Agent Task operations. Separates the StatusBarManager
 * calls and state management from the UI.
 */
class AgentTaskController(
    private val context: Context,
    private val statusBarManager: StatusBarManager?,
    private val mainExecutor: Executor,
    private val scope: CoroutineScope,
) {

    private val notificationsHandler = AgentTaskNotificationsHandler(context)
    private val screenWhispersController =
        AgentScreenWhispersController(
            context = context,
            scope = scope,
            onOutcomeChanged = { outcome ->
                uiState = uiState.copy(lastOperationOutcome = outcome)
            },
            onStatusChanged = { refreshStatus() },
        )

    init {
        loadLauncherApps()
    }

    private fun loadLauncherApps() {
        scope.launch(Dispatchers.IO) {
            val pm = context.packageManager
            val intent = Intent(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) }
            val resolveInfos = pm.queryIntentActivities(intent, 0)
            val apps =
                resolveInfos
                    .map { info ->
                        val iconRes = info.activityInfo.getIconResource()
                        val icon =
                            if (iconRes != 0) {
                                Icon.createWithResource(info.activityInfo.packageName, iconRes)
                            } else {
                                null
                            }
                        LauncherApp(
                            packageName = info.activityInfo.packageName,
                            activityName = info.activityInfo.name,
                            label = info.loadLabel(pm).toString(),
                            icon = icon,
                        )
                    }
                    .sortedBy { it.label }

            withContext(Dispatchers.Main) { uiState = uiState.copy(launcherApps = apps) }
        }
    }

    // Thread-safe formatter cached at class level
    private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm:ss.SSS")

    // Single source of truth for UI state
    var uiState by mutableStateOf(AgentTaskUiState())
        private set

    private val outcomeReceiver =
        object : OutcomeReceiver<AgentTaskOutcome, Throwable> {
            override fun onResult(result: AgentTaskOutcome) {
                scope.launch(Dispatchers.IO) {
                    val bounds =
                        context.display?.displayId?.let { displayId ->
                            statusBarManager?.getAgentStateScreenLocation(displayId)
                        } ?: null
                    withContext(Dispatchers.Main) {
                        uiState =
                            uiState.copy(
                                lastOperationOutcome =
                                    uiState.lastOperationOutcome.copy(
                                        status = OperationStatus.SUCCESS,
                                        stateChanged = result.isStateChanged,
                                        eventShown = result.isEventShown,
                                        timestamp = getCurrentTimestamp(),
                                        bounds = bounds,
                                    )
                            )
                    }
                }
            }

            override fun onError(error: Throwable) {
                uiState =
                    uiState.copy(
                        lastOperationOutcome =
                            uiState.lastOperationOutcome.copy(
                                status = OperationStatus.ERROR,
                                errorMessage = error.message ?: "Unknown error",
                                timestamp = getCurrentTimestamp(),
                            )
                    )
            }
        }

    fun setUnderstanderEnabled(enabled: Boolean) {
        uiState = uiState.copy(isUnderstanderEnabled = enabled)
        screenWhispersController.setUnderstanderEnabled(enabled)
    }

    fun triggerScreenWhisper(text: String) {
        screenWhispersController.triggerScreenWhisper(text)
    }

    /** Checks whether the activity alias for AGENT_TASK_MAIN is enabled. */
    fun isAgentTaskActivityEnabled(): Boolean {
        val componentName = ComponentName(context, "com.example.android.agenttask.AgentTaskAlias")
        val state = context.packageManager.getComponentEnabledSetting(componentName)
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
            state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT // Default state is enabled
    }

    /** Enables or disables the activity alias associated with AGENT_TASK_MAIN intent. */
    fun setAgentTaskActivityEnabled(enabled: Boolean) {
        val componentName = ComponentName(context, "com.example.android.agenttask.AgentTaskAlias")
        val newState =
            if (enabled) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            } else {
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            }
        context.packageManager.setComponentEnabledSetting(
            componentName,
            newState,
            PackageManager.DONT_KILL_APP,
        )
        refreshStatus()
    }

    /** Refreshes the status indicators from the StatusBarManager. */
    fun refreshStatus() {
        scope.launch(Dispatchers.IO) {
            val activityEnabled = isAgentTaskActivityEnabled()
            val understanderEnabled = screenWhispersController.isUnderstanderEnabled()
            if (statusBarManager == null) {
                withContext(Dispatchers.Main) {
                    uiState =
                        uiState.copy(
                            isFeatureSupported = false,
                            canSetTask = false,
                            isAgentTaskActivityEnabled = activityEnabled,
                            isUnderstanderEnabled = understanderEnabled,
                        )
                }
            } else {
                try {
                    val supported = statusBarManager.isAgentTaskFeatureSupported()
                    val allowed = statusBarManager.canSetAgentTask()
                    withContext(Dispatchers.Main) {
                        uiState =
                            uiState.copy(
                                isFeatureSupported = supported,
                                canSetTask = allowed,
                                isAgentTaskActivityEnabled = activityEnabled,
                                isUnderstanderEnabled = understanderEnabled,
                            )
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        uiState =
                            uiState.copy(
                                isFeatureSupported = false,
                                canSetTask = false,
                                isAgentTaskActivityEnabled = activityEnabled,
                                isUnderstanderEnabled = understanderEnabled,
                            )
                    }
                }
            }
        }
    }

    /** Constructs and calls system service setAgentTask(). */
    fun setAgentTask(
        context: Context,
        stateConfig: AgentTaskStateConfig = AgentTaskStateConfig(),
        eventConfig: AgentTaskEventConfig = AgentTaskEventConfig(),
        actionConfig: AgentTaskActionConfig = AgentTaskActionConfig(),
        notificationConfig: AgentTaskNotificationConfig = AgentTaskNotificationConfig(),
    ) {
        val sbm = statusBarManager ?: return

        val summary =
            buildRequestSummary(
                stateConfig = stateConfig,
                eventConfig = eventConfig,
                actionConfig = actionConfig,
                notificationConfig = notificationConfig,
            )
        uiState =
            uiState.copy(
                lastOperationOutcome =
                    OperationOutcome(
                        status = OperationStatus.IN_PROGRESS,
                        timestamp = getCurrentTimestamp(),
                        requestSummary = summary,
                    )
            )

        scope.launch(Dispatchers.IO) {
            try {
                // 1. Create the launcher intent
                val intent =
                    if (actionConfig.targetApp != null) {
                        Intent().apply {
                            setClassName(
                                actionConfig.targetApp.packageName,
                                actionConfig.targetApp.activityName,
                            )
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                    } else {
                        Intent(context, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        }
                    }
                val pendingIntent =
                    if (actionConfig.setPendingIntent) {
                        PendingIntent.getActivity(
                            context,
                            0,
                            intent,
                            PendingIntent.FLAG_MUTABLE or
                                PendingIntent.FLAG_UPDATE_CURRENT or
                                Intent.FILL_IN_SOURCE_BOUNDS,
                        )
                    } else null

                // 2. Load the selected vector drawable icon
                val stateIcon = Icon.createWithResource(context, stateConfig.iconResId)

                // 3. Assemble the task state if enabled
                val contentDescription = "Agent task is ${getIconName(stateConfig.iconResId)}"
                val state =
                    if (stateConfig.enabled) {
                        AgentTaskState.Builder(stateIcon, contentDescription)
                            .apply {
                                setShouldLoopAnimation(stateConfig.shouldLoopAnimation)
                                setShouldInterruptPreviousAnimation(
                                    stateConfig.shouldInterruptPreviousAnimation
                                )
                                if (pendingIntent != null) {
                                    setClickAction(pendingIntent)
                                }
                            }
                            .build()
                    } else {
                        null
                    }

                // 4. Assemble the task event if enabled
                val leadingIcons = mutableListOf<Icon>()
                val targetAppIcon = actionConfig.targetApp?.icon
                if (targetAppIcon != null) {
                    leadingIcons.add(targetAppIcon)
                }
                eventConfig.leadingIconResIds.forEach {
                    leadingIcons.add(Icon.createWithResource(context, it))
                }
                val trailingIcons =
                    eventConfig.trailingIconResIds.map { Icon.createWithResource(context, it) }

                val eventBackground =
                    eventConfig.backgroundResId?.let { Icon.createWithResource(context, it) }
                val event =
                    if (eventConfig.enabled) {
                        if (!TextUtils.isEmpty(eventConfig.text)) {
                            AgentTaskEvent.Builder(eventConfig.text)
                                .apply {
                                    val maxLeading = AgentTaskEvent.getMaxAllowedLeadingIcons()
                                    if (leadingIcons.isNotEmpty()) {
                                        setLeadingIcons(leadingIcons.take(maxLeading))
                                    }
                                    val maxTrailing = AgentTaskEvent.getMaxAllowedTrailingIcons()
                                    if (trailingIcons.isNotEmpty()) {
                                        setTrailingIcons(trailingIcons.take(maxTrailing))
                                    }
                                    setBackground(eventBackground)
                                    if (pendingIntent != null) {
                                        setClickAction(pendingIntent)
                                    }
                                }
                                .build()
                        } else {
                            val maxLeading = AgentTaskEvent.getMaxAllowedLeadingIcons()
                            val leadingIcons = leadingIcons.take(maxLeading)
                            val maxTrailing = AgentTaskEvent.getMaxAllowedTrailingIcons()
                            val trailingIcons = trailingIcons.take(maxTrailing)
                            AgentTaskEvent.Builder(leadingIcons, trailingIcons)
                                .apply {
                                    setBackground(eventBackground)
                                    if (pendingIntent != null) {
                                        setClickAction(pendingIntent)
                                    }
                                }
                                .build()
                        }
                    } else {
                        null
                    }

                val update =
                    AgentTaskUpdate.Builder()
                        .setAgentTaskState(state)
                        .setAgentTaskEvent(event)
                        .build()

                if (notificationConfig.postNotification) {
                    var flags = 0
                    if (notificationConfig.hideStatusBarIcon) {
                        flags =
                            flags or Notification.FLAG_AGENT_TASK_INTERACTION_HIDE_STATUS_BAR_ICON
                    }
                    if (notificationConfig.hideVisualAlert) {
                        flags = flags or Notification.FLAG_AGENT_TASK_INTERACTION_HIDE_VISUAL_ALERTS
                    }
                    notificationsHandler.postNotification(
                        stateEnabled = stateConfig.enabled,
                        eventEnabled = eventConfig.enabled,
                        stateIcon = stateIcon,
                        contentDescription = contentDescription,
                        eventIcon = leadingIcons.firstOrNull(),
                        eventText = eventConfig.text,
                        pendingIntent = pendingIntent,
                        agentInteractionFlags = flags,
                    )
                }

                // 5. Invoke the system service on the background thread
                sbm.setAgentTask(update, mainExecutor, outcomeReceiver)
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    uiState =
                        uiState.copy(
                            lastOperationOutcome =
                                OperationOutcome(
                                    status = OperationStatus.ERROR,
                                    errorMessage = "Exception during setAgentTask: ${e.message}",
                                    timestamp = getCurrentTimestamp(),
                                )
                        )
                }
            }
        }
    }

    /** Clears the active agent task space. */
    fun clearAgentTask() {
        val sbm = statusBarManager ?: return

        uiState =
            uiState.copy(
                lastOperationOutcome =
                    OperationOutcome(
                        status = OperationStatus.IN_PROGRESS,
                        timestamp = getCurrentTimestamp(),
                        requestSummary = "Clear Agent Task",
                    )
            )

        scope.launch(Dispatchers.IO) {
            try {
                sbm.setAgentTask(null, mainExecutor, outcomeReceiver)
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    uiState =
                        uiState.copy(
                            lastOperationOutcome =
                                OperationOutcome(
                                    status = OperationStatus.ERROR,
                                    errorMessage = "Exception during clear: ${e.message}",
                                    timestamp = getCurrentTimestamp(),
                                )
                        )
                }
            }
        }
    }

    /**
     * Sends 3 custom animated icons to the setAgentTask state API in a row, before each animation
     * actually finishes.
     */
    fun sendThreeAnimatedIcons(
        context: Context,
        targetApp: LauncherApp?,
        shouldInterruptPreviousAnimationIndex: Int? = null,
    ) {
        scope.launch {
            val icons =
                listOf(
                    R.drawable.ic_agent_task_sun_to_moon,
                    R.drawable.ic_agent_task_moon_to_saturn,
                    R.drawable.ic_agent_task_saturn_to_star,
                )
            for ((index, icon) in icons.withIndex()) {
                val shouldInterrupt = shouldInterruptPreviousAnimationIndex == index
                setAgentTask(
                    context = context,
                    stateConfig =
                        AgentTaskStateConfig(
                            enabled = true,
                            iconResId = icon,
                            shouldInterruptPreviousAnimation = shouldInterrupt,
                        ),
                    actionConfig = AgentTaskActionConfig(targetApp = targetApp),
                )
                // 0.5 seconds delay between updates (faster than 2s animation of each icon)
                delay(500)
            }
        }
    }

    /** Sends 2 static icons followed by 1 animated icon to the setAgentTask state API in a row. */
    fun sendTwoStaticOneAnimatedIcon(context: Context, targetApp: LauncherApp?) {
        scope.launch {
            val staticIcons = listOf(R.drawable.ic_agent_task, R.drawable.ic_agent_task_done)
            for (icon in staticIcons) {
                setAgentTask(
                    context = context,
                    stateConfig = AgentTaskStateConfig(enabled = true, iconResId = icon),
                    actionConfig = AgentTaskActionConfig(targetApp = targetApp),
                )
                delay(200)
            }
            // Send the animated icon last
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_sun_to_moon,
                    ),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
        }
    }

    /**
     * Sends Whisper A + Icon A, then Icon B, then Whisper C + Icon C in rapid succession to verify
     * Option 1 queue preservation.
     */
    fun sendWhisperOverrideKeepQueue(context: Context, targetApp: LauncherApp?) {
        scope.launch {
            // Update A: Whisper A + Icon A
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_sun_to_moon,
                    ),
                eventConfig = AgentTaskEventConfig(enabled = true, text = "Whisper A"),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
            delay(500)

            // Update B: State B (no event)
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_moon_to_saturn,
                    ),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
            delay(500)

            // Update C: Whisper C + Icon C (no interrupt)
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_saturn_to_star,
                        shouldInterruptPreviousAnimation = false,
                    ),
                eventConfig = AgentTaskEventConfig(enabled = true, text = "Whisper C (Override)"),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
        }
    }

    /**
     * Sends Whisper A + Icon A, then an interrupting State B update to verify state interrupt does
     * not dismiss the active whisper.
     */
    fun sendStateInterruptDuringWhisper(context: Context, targetApp: LauncherApp?) {
        scope.launch {
            // Update A: Whisper A + Icon A
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_sun_to_moon,
                    ),
                eventConfig = AgentTaskEventConfig(enabled = true, text = "Whisper A"),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
            delay(1000)

            // Update B: State B (interrupt = true, no event)
            setAgentTask(
                context = context,
                stateConfig =
                    AgentTaskStateConfig(
                        enabled = true,
                        iconResId = R.drawable.ic_agent_task_moon_to_saturn,
                        shouldInterruptPreviousAnimation = true,
                    ),
                actionConfig = AgentTaskActionConfig(targetApp = targetApp),
            )
        }
    }

    private fun buildRequestSummary(
        stateConfig: AgentTaskStateConfig,
        eventConfig: AgentTaskEventConfig,
        actionConfig: AgentTaskActionConfig,
        notificationConfig: AgentTaskNotificationConfig,
    ): String {
        val iconName = getIconName(stateConfig.iconResId)
        val targetName = actionConfig.targetApp?.label ?: "Self"
        val parts = mutableListOf<String>()
        if (stateConfig.enabled) {
            parts.add("State (Icon: $iconName, Target: $targetName)")
        }
        if (eventConfig.enabled) {
            val eventBackgroundName =
                when (eventConfig.backgroundResId) {
                    R.drawable.ic_pill_animated_background -> "Pill Gradient"
                    R.drawable.ic_material_theme_background -> "Theme Colors v1"
                    R.drawable.ic_material_theme_attr_tokens -> "Theme Colors v2"
                    R.drawable.ic_material_theme_animated_background -> "Theme Colors (Anim)"
                    R.drawable.ic_tall_striped_background -> "Tall Stripes"
                    R.drawable.bg_raster_frame2 -> "Light Yellow"
                    R.drawable.bg_animated_raster -> "Raster (Anim)"
                    R.drawable.bg_animated_raster_gif -> "Raster GIF (Anim)"
                    R.drawable.bg_static_raster -> "Raster (Static)"
                    R.drawable.bg_static_raster_nine -> "Raster 9-Patch (Static)"
                    null -> "Default"
                    else -> "Unknown (${eventConfig.backgroundResId})"
                }
            parts.add(
                "Event (\"${eventConfig.text}\", Target: $targetName, Bg: $eventBackgroundName)"
            )
        }

        val flagParts = mutableListOf<String>()
        if (notificationConfig.hideStatusBarIcon) flagParts.add("hide_icon")
        if (notificationConfig.hideVisualAlert) flagParts.add("hide_visual_alert")
        if (flagParts.isNotEmpty()) {
            parts.add("Flags: ${flagParts.joinToString("|")}")
        }

        if (parts.isEmpty()) {
            return "Empty Update"
        }
        return parts.joinToString(", ")
    }

    private fun getIconName(iconResId: Int): String {
        return when (iconResId) {
            R.drawable.ic_agent_task -> "Default"
            R.drawable.ic_agent_task_done -> "Done"
            R.drawable.ic_agent_task_play -> "Play"
            R.drawable.ic_agent_task_spinning -> "Spinning (AVD)"
            R.drawable.ic_agent_task_pulsing -> "Pulsing (AVD)"
            R.drawable.ic_agent_task_loading -> "Loading (AVD, Infinite)"
            R.drawable.ic_agent_task_sun_to_moon -> "Sun to Moon (AVD)"
            R.drawable.ic_agent_task_moon_to_saturn -> "Moon to Saturn (AVD)"
            R.drawable.ic_agent_task_saturn_to_star -> "Saturn to Star (AVD)"
            R.drawable.ic_agent_task_spinning_airplane -> "Spinning Airplane (AVD, 5s)"
            R.drawable.ic_animated_raster -> "Raster (Anim)"
            R.drawable.ic_animated_raster_gif -> "Raster GIF (Anim)"
            R.drawable.ic_static_raster -> "Raster (Static)"
            R.drawable.ic_static_raster_nine -> "Raster 9-Patch (Static)"
            else -> "Unknown ($iconResId)"
        }
    }

    private fun getCurrentTimestamp(): String {
        return LocalTime.now().format(timeFormatter)
    }
}
