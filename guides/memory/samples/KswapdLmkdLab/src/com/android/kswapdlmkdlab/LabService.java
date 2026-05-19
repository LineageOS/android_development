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

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.util.Log;

public class LabService extends Service {
    private static final String TAG = "KswapdLmkdLab.Svc";
    public static final String EXTRA_ALLOCATE_SIZE = "com.android.kswapdlmkdlab.EXTRA_ALLOCATE_SIZE";

    static {
        System.loadLibrary("kswapdlmkdlab_jni");
    }

    private native void allocateNativeMemory(long size);

    @Override
    public void onCreate() {
        super.onCreate();
        Log.d(TAG, "LabService created");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Log.d(TAG, "LabService started");
        if (intent != null) {
            long allocSize = intent.getLongExtra(EXTRA_ALLOCATE_SIZE, 0);
            if (allocSize > 0) {
                Log.d(TAG, "Allocating " + allocSize + " bytes in service process");
                allocateNativeMemory(allocSize);
            }
        }
        return START_NOT_STICKY;
    }

    private final IBinder binder = new Binder();

    @Override
    public IBinder onBind(Intent intent) {
        Log.d(TAG, "LabService bound");
        return binder;
    }
}
