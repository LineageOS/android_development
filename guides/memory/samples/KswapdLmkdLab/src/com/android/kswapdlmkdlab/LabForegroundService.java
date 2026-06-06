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

package com.android.kswapdlmkdlab;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.util.Log;

public class LabForegroundService extends Service {
    private static final String TAG = "KswapdLmkdLab.Fgs";
    private static final String CHANNEL_ID = "lab_channel";
    public static final String EXTRA_ALLOCATE_SIZE = "com.android.kswapdlmkdlab.EXTRA_ALLOCATE_SIZE";
    private final IBinder binder = new Binder();

    static {
        System.loadLibrary("kswapdlmkdlab_jni");
    }

    private native void allocateNativeMemory(long size);

    @Override
    public void onCreate() {
        super.onCreate();
        Log.d(TAG, "LabForegroundService created");
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Log.d(TAG, "LabForegroundService started");

        Notification notification = new Notification.Builder(this, CHANNEL_ID)
                .setContentTitle("Lab Foreground Service")
                .setContentText("Running...")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .build();

        startForeground(1, notification);

        if (intent != null) {
            long allocSize = intent.getLongExtra(EXTRA_ALLOCATE_SIZE, 0);
            if (allocSize > 0) {
                Log.d(TAG, "Allocating " + allocSize + " bytes in FGS process");
                allocateNativeMemory(allocSize);
            }
        }

        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        Log.d(TAG, "LabForegroundService bound");
        return binder;
    }

    private void createNotificationChannel() {
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Lab Channel",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }
}
