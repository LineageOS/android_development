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

import android.app.Flags
import android.app.PendingIntent
import android.app.personalcontext.PersonalContextManager
import android.app.personalcontext.hint.UserInputHint as AppUserInputHint
import android.app.personalcontext.insight.ActionableInsight
import android.app.personalcontext.insight.InsightActionDetails
import android.app.personalcontext.insight.InsightDisplayDetails
import android.app.personalcontext.insight.ScreenWhisperInsight
import android.content.Intent
import android.service.personalcontext.hint.HintFilter
import android.service.personalcontext.hint.UserInputHint
import android.service.personalcontext.understander.ContextUnderstanderService
import android.service.personalcontext.understander.UnderstandRequest
import android.service.personalcontext.understander.UnderstandResult
import androidx.annotation.RequiresFlag

/**
 * Sample implementation of [ContextUnderstanderService] demonstrating how an agent receives context
 * hints from the platform and generates screen whisper insights.
 */
class AgentContextUnderstanderService : ContextUnderstanderService() {

    override fun onInitializeFilter(): HintFilter {
        return HintFilter.Builder()
            .addHintType(UserInputHint::class.java, HintFilter.FILTER_TYPE_ALLOWED)
            .build()
    }

    override fun onUnderstand(request: UnderstandRequest): UnderstandResult {
        val builder = UnderstandResult.Builder(request)

        // Extract the user input text from triggering hints if available
        var whisperText = DEFAULT_WHISPER_TEXT
        for (hint in request.hints) {
            if (hint is AppUserInputHint) {
                val text = hint.userInputText?.text?.toString()
                if (!text.isNullOrBlank()) {
                    whisperText = text
                    break
                }
            }
        }

        // Build a Screen Whisper insight if the destination was requested
        if (Flags.statusBarAgentIcon()) {
            if ((request.destinations and PersonalContextManager.DESTINATION_SCREEN_WHISPER) != 0) {
                val whisperInsight = createWhisperInsight(whisperText)
                builder.setResponseForDestination(
                    PersonalContextManager.DESTINATION_SCREEN_WHISPER,
                    whisperInsight,
                )
            }
        }

        return builder.build()
    }

    @RequiresFlag(Flags.FLAG_STATUS_BAR_AGENT_ICON)
    private fun createWhisperInsight(text: String): ScreenWhisperInsight {
        val displayDetails = InsightDisplayDetails.Builder(text).build()
        val actionDetails =
            InsightActionDetails.Builder()
                .setPendingIntent(
                    PendingIntent.getActivity(
                        this,
                        0,
                        Intent(this, MainActivity::class.java),
                        PendingIntent.FLAG_IMMUTABLE,
                    )
                )
                .build()
        val actionableInsight =
            ActionableInsight(actionDetails, displayDetails, /* branding= */ null)
        return ScreenWhisperInsight.Builder(actionableInsight).build()
    }

    companion object {
        private const val DEFAULT_WHISPER_TEXT = "Screen Whisper"
    }
}
