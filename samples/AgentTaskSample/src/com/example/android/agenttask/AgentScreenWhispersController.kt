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

import android.content.ComponentName
import android.content.Context
import android.graphics.Rect
import android.service.personalcontext.PersonalContextManager
import android.service.personalcontext.hint.UserInputHint
import android.service.personalcontext.hint.UserInputText
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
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
    fun isUnderstanderEnabled(): Boolean {
        val manager = personalContextManager ?: return false
        return try {
            manager.enabledUnderstanders.contains(understanderComponentName)
        } catch (e: Exception) {
            false
        }
    }

    /** Enables or disables the personal context understander. */
    fun setUnderstanderEnabled(enabled: Boolean) {
        scope.launch(Dispatchers.IO) {
            runWithPersonalContextManager {
                setUnderstanderEnabled(
                    understanderComponentName,
                    PersonalContextManager.UNDERSTANDER_TYPE_AGENT,
                    enabled,
                )
                delay(200)
                onStatusChanged()
            }
        }
    }

    /** Triggers a screen whisper by publishing a UserInputHint. */
    fun triggerScreenWhisper(text: String) {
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
                publishTriggeringHint(listOf(hint), /* renderTokens= */ emptyList())
                setSuccessOutcome("Sent hint: '$text'")
            }
        }
    }

    private suspend fun runWithPersonalContextManager(
        action: suspend PersonalContextManager.() -> Unit
    ) {
        if (personalContextManager == null) {
            setErrorOutcome("PersonalContextManager not available")
            return
        }
        if (!personalContextManager.isEnabled()) {
            setErrorOutcome("Personal Context is disabled system-wide.")
            return
        }
        try {
            personalContextManager.action()
        } catch (e: Exception) {
            setErrorOutcome(e.message ?: "Unknown error")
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
}
