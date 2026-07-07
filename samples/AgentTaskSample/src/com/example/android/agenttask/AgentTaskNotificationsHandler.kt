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
        createNotificationChannel()
    }

    private fun createNotificationChannel() {
        val channel =
            NotificationChannel(
                    CHANNEL_ID,
                    "Agent Task Notifications",
                    NotificationManager.IMPORTANCE_DEFAULT,
                )
                .apply { description = "Notifications posted for Agent Task updates" }
        notificationManager.createNotificationChannel(channel)
    }

    fun postNotification(
        stateEnabled: Boolean,
        eventEnabled: Boolean,
        stateIcon: Icon,
        contentDescription: String,
        eventIcon: Icon?,
        eventText: String,
        pendingIntent: PendingIntent?,
    ) {
        if (!stateEnabled && !eventEnabled) return

        if (eventEnabled) {
            postEventNotification(eventIcon, eventText, pendingIntent)
        } else {
            postStateNotification(stateIcon, contentDescription, pendingIntent)
        }
    }

    fun postStateNotification(
        stateIcon: Icon,
        contentDescription: String,
        pendingIntent: PendingIntent?,
    ) {
        val notification =
            Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(stateIcon)
                .setContentTitle("Agent Task State: $contentDescription")
                .setContentText(contentDescription)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()
        notificationManager.notify(NOTIFICATION_ID_STATE, notification)
    }

    fun postEventNotification(eventIcon: Icon?, eventText: String, pendingIntent: PendingIntent?) {
        val icon = eventIcon ?: Icon.createWithResource(context, R.drawable.ic_agent_task)
        val notification =
            Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(icon)
                .setContentTitle("Agent Task Event: $eventText")
                .setContentText(eventText)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()
        notificationManager.notify(NOTIFICATION_ID_EVENT, notification)
    }

    companion object {
        private const val CHANNEL_ID = "agent_task_channel"
        private const val NOTIFICATION_ID_STATE = 1001
        private const val NOTIFICATION_ID_EVENT = 1002
    }
}
