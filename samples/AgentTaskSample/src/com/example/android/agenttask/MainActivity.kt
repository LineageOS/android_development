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

import android.app.StatusBarManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.WindowInsetsController
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.lifecycleScope

class MainActivity : ComponentActivity() {

    private lateinit var controller: AgentTaskController

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val statusBarManager = getSystemService(Context.STATUS_BAR_SERVICE) as? StatusBarManager
        // Using the activity as context means that the lifecycle of the controller is tied to the
        // lifecycle of the activity. The context for the controller won't be maintained when the
        // activity is destroyed.
        controller =
            AgentTaskController(context = this, statusBarManager, mainExecutor, lifecycleScope)

        displayReceivedIconBounds(intent)

        setContent {
            val isDarkTheme = isSystemInDarkTheme()
            val context = LocalContext.current
            val colorScheme =
                if (isDarkTheme) dynamicDarkColorScheme(context)
                else dynamicLightColorScheme(context)

            DisposableEffect(isDarkTheme) {
                val insetsController = window.insetsController
                insetsController?.setSystemBarsAppearance(
                    if (isDarkTheme) 0 else WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                )
                onDispose {}
            }

            MaterialTheme(colorScheme = colorScheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    AgentTaskDashboard(
                        uiState = controller.uiState,
                        onRefreshStatus = { controller.refreshStatus() },
                        onToggleAgentTaskActivityEnabled = { enabled ->
                            controller.setAgentTaskActivityEnabled(enabled)
                        },
                        onSetTask = { stateConfig, eventConfig, actionConfig, notificationConfig ->
                            controller.setAgentTask(
                                context = this@MainActivity,
                                stateConfig = stateConfig,
                                eventConfig = eventConfig,
                                actionConfig = actionConfig,
                                notificationConfig = notificationConfig,
                            )
                        },
                        onClearTask = { controller.clearAgentTask() },
                        onSendThreeAnimatedIcons = { targetApp ->
                            controller.sendThreeAnimatedIcons(
                                this@MainActivity,
                                targetApp,
                                shouldInterruptPreviousAnimationIndex = null,
                            )
                        },
                        onSendThreeAnimatedIconsLastInterrupts = { targetApp ->
                            controller.sendThreeAnimatedIcons(
                                this@MainActivity,
                                targetApp,
                                shouldInterruptPreviousAnimationIndex = 2,
                            )
                        },
                        onSendTwoStaticOneAnimatedIcon = { targetApp ->
                            controller.sendTwoStaticOneAnimatedIcon(this@MainActivity, targetApp)
                        },
                        onSendWhisperOverrideKeepQueue = { targetApp ->
                            controller.sendWhisperOverrideKeepQueue(this@MainActivity, targetApp)
                        },
                        onSendStateInterruptDuringWhisper = { targetApp ->
                            controller.sendStateInterruptDuringWhisper(this@MainActivity, targetApp)
                        },
                        onToggleUnderstanderEnabled = { enabled ->
                            controller.setUnderstanderEnabled(enabled)
                        },
                        onTriggerScreenWhisper = { text -> controller.triggerScreenWhisper(text) },
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        displayReceivedIconBounds(intent)
    }

    /** Displays a toast with the received icon bounds when a click intent is invoked. */
    private fun displayReceivedIconBounds(intent: Intent?) {
        if (intent == null) {
            return
        }
        Toast.makeText(this, "Icon bounds: ${intent.sourceBounds}", Toast.LENGTH_SHORT).show()
    }
}
