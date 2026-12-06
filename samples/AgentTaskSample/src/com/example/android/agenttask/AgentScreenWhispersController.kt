/*
 * Copyright 2026 The Android Open Source Project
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

import android.app.personalcontext.PersonalContextManager
import android.app.personalcontext.hint.UserInputHint
import android.app.personalcontext.hint.UserInputText
import android.content.ComponentName
import android.content.Context
import android.graphics.Rect
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Controller to manage screen whispers and personal context understander status. */
class AgentScreenWhispersController(
    private val context: Context,
    private val scope: CoroutineScope,
    private val onOutcomeChanged: (OperationOutcome) -> Unit,
    private val onStatusChanged: () -> Unit,
) {

    private val personalContextManager =
        context.getSystemService(PersonalContextManager::class.java)
    private val understanderComponentName =
        ComponentName(context, AgentContextUnderstanderService::class.java)
    private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm:ss.SSS")

    /** Checks whether the personal context understander is enabled. */
    internal fun isUnderstanderEnabled(): Boolean {
        return try {
            val setting =
                android.provider.Settings.Secure.getString(
                    context.contentResolver,
                    "personal_context_enabled_understander_components",
                )
            setting?.contains(understanderComponentName.flattenToString()) ?: false
        } catch (e: Exception) {
            false
        }
    }

    /** Triggers a screen whisper by publishing a UserInputHint. */
    fun triggerScreenWhisper(text: String) {
        if (!isUnderstanderEnabled()) {
            scope.launch {
                setErrorOutcome("Context Understander is disabled.\n\nSetup:\n$SETUP_GUIDANCE")
            }
            return
        }

        scope.launch(Dispatchers.IO) {
            runWithPersonalContextManager {
                val userInputText =
                    UserInputText.Builder()
                        .setText(text)
                        .setViewNodeBoundingBox(Rect(0, 0, 0, 0))
                        .build()
                val hint =
                    UserInputHint.Builder(userInputText)
                        .setSourceAppActivityComponentName(
                            ComponentName(context, MainActivity::class.java)
                        )
                        .build()
                publishTriggeringHint(listOf(hint))
                setSuccessOutcome("Sent hint: '$text'")
            }
        }
    }

    private suspend fun runWithPersonalContextManager(
        action: suspend PersonalContextManager.() -> Unit
    ) {
        if (personalContextManager == null) {
            setErrorOutcome("PersonalContextManager not available.\n\nSetup:\n$SETUP_GUIDANCE")
            return
        }
        if (!personalContextManager.isEnabled()) {
            setErrorOutcome("Personal Context is disabled system-wide.\n\nSetup:\n$SETUP_GUIDANCE")
            return
        }
        try {
            personalContextManager.action()
        } catch (e: Exception) {
            setErrorOutcome("${e.message ?: "Unknown error"}\n\nSetup:\n$SETUP_GUIDANCE")
        }
    }

    private suspend fun setErrorOutcome(message: String) {
        withContext(Dispatchers.Main) {
            onOutcomeChanged(
                OperationOutcome(
                    status = OperationStatus.ERROR,
                    errorMessage = message,
                    timestamp = getCurrentTimestamp(),
                )
            )
        }
    }

    private suspend fun setSuccessOutcome(summary: String) {
        withContext(Dispatchers.Main) {
            onOutcomeChanged(
                OperationOutcome(
                    status = OperationStatus.SUCCESS,
                    timestamp = getCurrentTimestamp(),
                    requestSummary = summary,
                )
            )
        }
    }

    private fun getCurrentTimestamp(): String {
        return LocalTime.now().format(timeFormatter)
    }

    companion object {
        private val SETUP_GUIDANCE =
            """
            1. Enable in Android Settings:
               Settings > Apps > Default apps > Digital assistant app
               - Set 'Agent Task Sample' as default assistant
               - Turn ON 'Proactive Assistance'

            2. If Personal Context is disabled system-wide:
               - adb shell settings put secure personal_context_enabled 1
            """
                .trimIndent()
    }
}
