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
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.graphics.drawable.Icon

/** Handles posting notifications for Agent Task state and event updates. */
class AgentTaskNotificationsHandler(private val context: Context) {

    private val notificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    init {
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        val stateChannel =
            NotificationChannel(
                    STATE_CHANNEL_ID,
                    "Agent Task State",
                    NotificationManager.IMPORTANCE_DEFAULT,
                )
                .apply { description = "Notifications posted for Agent Task state updates" }
        val eventChannel =
            NotificationChannel(
                    EVENT_CHANNEL_ID,
                    "Agent Task Events",
                    NotificationManager.IMPORTANCE_MAX,
                )
                .apply { description = "Notifications posted for Agent Task event updates" }
        notificationManager.createNotificationChannel(stateChannel)
        notificationManager.createNotificationChannel(eventChannel)
    }

    fun postNotification(
        stateEnabled: Boolean,
        eventEnabled: Boolean,
        stateIcon: Icon,
        contentDescription: String,
        eventIcon: Icon?,
        eventText: String,
        pendingIntent: PendingIntent?,
        agentInteractionFlags: Int,
    ) {
        if (!stateEnabled && !eventEnabled) return

        if (eventEnabled) {
            postEventNotification(eventIcon, eventText, pendingIntent, agentInteractionFlags)
        } else {
            postStateNotification(
                stateIcon,
                contentDescription,
                pendingIntent,
                agentInteractionFlags,
            )
        }
    }

    fun postStateNotification(
        stateIcon: Icon,
        contentDescription: String,
        pendingIntent: PendingIntent?,
        agentInteractionFlags: Int,
    ) {
        if (!Flags.statusBarAgentIcon()) {
            return
        }
        val notification =
            Notification.Builder(context, STATE_CHANNEL_ID)
                .setSmallIcon(stateIcon)
                .setContentTitle("Agent Task State: $contentDescription")
                .setContentText(contentDescription)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .setAgentInteractionFlags(agentInteractionFlags)
                .build()
        notificationManager.notify(NOTIFICATION_ID_STATE, notification)
    }

    fun postEventNotification(
        eventIcon: Icon?,
        eventText: String,
        pendingIntent: PendingIntent?,
        agentInteractionFlags: Int,
    ) {
        if (!Flags.statusBarAgentIcon()) {
            return
        }
        val icon = eventIcon ?: Icon.createWithResource(context, R.drawable.ic_agent_task)
        val notification =
            Notification.Builder(context, EVENT_CHANNEL_ID)
                .setSmallIcon(icon)
                .setContentTitle("Agent Task Event: $eventText")
                .setContentText(eventText)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .setAgentInteractionFlags(agentInteractionFlags)
                .build()
        notificationManager.notify(NOTIFICATION_ID_EVENT, notification)
    }

    companion object {
        private const val STATE_CHANNEL_ID = "agent_task_state_channel"
        private const val EVENT_CHANNEL_ID = "agent_task_event_channel"
        private const val NOTIFICATION_ID_STATE = 1001
        private const val NOTIFICATION_ID_EVENT = 1002
    }
}
