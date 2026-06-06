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

import android.animation.ObjectAnimator;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.util.Log;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * Main activity of the KswapdLmkdLab app.
 * This activity orchestrates the entire workflow automatically upon launch:
 * 1. Spawns subprocesses in specific OOM buckets (Cached, Service, Foreground Service).
 * 2. Commands them to allocate memory to become attractive targets for LMKD.
 * 3. Monitors them for death and UNBINDS to let them stay dead.
 * 4. Automatically ramps up memory use in the main process.
 * 5. Records memory usage when each monitored process dies and shows it in the table.
 */
public class MainActivity extends Activity {
    private static final String TAG = "KswapdLmkdLab.Main";
    private static final long ALLOCATION_SIZE = 100 * 1024 * 1024; // 100MB
    private static final long ALLOCATION_INTERVAL = 200; // 200ms
    private static final long SUBPROCESS_ALLOCATION_SIZE = 500 * 1024 * 1024; // 500MB

    private TextView titleText;
    private TextView counterText;
    private TextView cachedStatusText;
    private TextView serviceStatusText;
    private TextView fgsStatusText;
    private TextView cachedDiedAtText;
    private TextView serviceDiedAtText;
    private TextView fgsDiedAtText;

    private long totalAllocated = 0;

    private IBinder cachedBinder;
    private IBinder serviceBinder;
    private IBinder fgsBinder;

    private boolean cachedAlive = false;
    private boolean serviceAlive = false;
    private boolean fgsAlive = false;

    private long cachedDeathAlloc = -1;
    private long serviceDeathAlloc = -1;
    private long fgsDeathAlloc = -1;

    private final Handler handler = new Handler();
    private boolean running = false;

    static {
        System.loadLibrary("kswapdlmkdlab_jni");
    }

    private native void allocateNativeMemory(long size);

    private final ServiceConnection cachedConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            Log.d(TAG, "Connected to CachedService");
            cachedBinder = service;
            cachedAlive = true;
            updateStatusUI();
            try {
                service.linkToDeath(() -> {
                    Log.d(TAG, "Cached process died");
                    cachedAlive = false;
                    cachedDeathAlloc = totalAllocated;
                    runOnUiThread(() -> updateStatusUI());
                    // Unbind to prevent system from restarting it
                    unbindService(this);
                }, 0);
            } catch (Exception e) {
                Log.e(TAG, "Failed to link to death for cached", e);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            Log.d(TAG, "Disconnected from CachedService");
            cachedAlive = false;
            updateStatusUI();
        }
    };

    private final ServiceConnection serviceConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            Log.d(TAG, "Connected to LabService");
            serviceBinder = service;
            serviceAlive = true;
            updateStatusUI();
            try {
                service.linkToDeath(() -> {
                    Log.d(TAG, "Service process died");
                    serviceAlive = false;
                    serviceDeathAlloc = totalAllocated;
                    runOnUiThread(() -> updateStatusUI());
                    // Unbind to prevent system from restarting it
                    unbindService(this);
                }, 0);
            } catch (Exception e) {
                Log.e(TAG, "Failed to link to death for service", e);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            Log.d(TAG, "Disconnected from LabService");
            serviceAlive = false;
            updateStatusUI();
        }
    };

    private final ServiceConnection fgsConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            Log.d(TAG, "Connected to LabForegroundService");
            fgsBinder = service;
            fgsAlive = true;
            updateStatusUI();
            try {
                service.linkToDeath(() -> {
                    Log.d(TAG, "Foreground Service process died");
                    fgsAlive = false;
                    fgsDeathAlloc = totalAllocated;
                    runOnUiThread(() -> updateStatusUI());
                    // Unbind to prevent system from restarting it
                    unbindService(this);
                }, 0);
            } catch (Exception e) {
                Log.e(TAG, "Failed to link to death for FGS", e);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            Log.d(TAG, "Disconnected from LabForegroundService");
            fgsAlive = false;
            updateStatusUI();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Log.d(TAG, "MainActivity created");
        setContentView(R.layout.activity_main);

        titleText = findViewById(R.id.title_text);
        counterText = findViewById(R.id.counter_text);
        cachedStatusText = findViewById(R.id.cached_status);
        serviceStatusText = findViewById(R.id.service_status);
        fgsStatusText = findViewById(R.id.fgs_status);
        cachedDiedAtText = findViewById(R.id.cached_died_at);
        serviceDiedAtText = findViewById(R.id.service_died_at);
        fgsDiedAtText = findViewById(R.id.fgs_died_at);

        // Start the automated workflow after a short delay to allow system to settle
        handler.postDelayed(this::startAutomatedWorkflow, 5000);
    }

    /**
     * Updates the UI with current allocation size and status of subprocesses.
     */
    private void updateStatusUI() {
        long subProcessTotal = 0;
        if (cachedAlive) subProcessTotal += SUBPROCESS_ALLOCATION_SIZE;
        if (serviceAlive) subProcessTotal += SUBPROCESS_ALLOCATION_SIZE;
        if (fgsAlive) subProcessTotal += SUBPROCESS_ALLOCATION_SIZE;

        long totalAcrossProcesses = totalAllocated + subProcessTotal;

        counterText.setText(String.format("Total Allocated: %d MB\n(Main: %d MB, Subs: %d MB)",
                totalAcrossProcesses / (1024 * 1024),
                totalAllocated / (1024 * 1024),
                subProcessTotal / (1024 * 1024)));

        cachedStatusText.setText(cachedAlive ? "💚" : "💀");
        serviceStatusText.setText(serviceAlive ? "💚" : "💀");
        fgsStatusText.setText(fgsAlive ? "💚" : "💀");

        if (cachedDeathAlloc >= 0) {
            cachedDiedAtText.setText(String.format("%d MB", cachedDeathAlloc / (1024 * 1024)));
        }
        if (serviceDeathAlloc >= 0) {
            serviceDiedAtText.setText(String.format("%d MB", serviceDeathAlloc / (1024 * 1024)));
        }
        if (fgsDeathAlloc >= 0) {
            fgsDiedAtText.setText(String.format("%d MB", fgsDeathAlloc / (1024 * 1024)));
        }

        // Simple animation on counter
        ObjectAnimator scaleX = ObjectAnimator.ofFloat(counterText, "scaleX", 1.0f, 1.05f, 1.0f);
        ObjectAnimator scaleY = ObjectAnimator.ofFloat(counterText, "scaleY", 1.0f, 1.05f, 1.0f);
        scaleX.setDuration(100);
        scaleY.setDuration(100);
        scaleX.start();
        scaleY.start();
    }

    private void startAutomatedWorkflow() {
        Log.d(TAG, "Starting automated workflow...");

        // 1. Start Cached process
        startCachedProcess();
        // 2. Start Service process
        startLabService();

        // 3. Start Foreground Service process
        startLabForegroundService();

        updateStatusUI();

        // Wait for processes to start and settle before allocating
        handler.postDelayed(this::startAllocationLoop, 5000);
    }

    private void startAllocationLoop() {
        Log.d(TAG, "Starting allocation loop...");
        running = true;
        handler.post(allocationRunnable);
    }

    private final Runnable allocationRunnable = new Runnable() {
        @Override
        public void run() {
            if (!running) return;

            allocateMemory();

            // Check if all are dead
            if (!cachedAlive && !serviceAlive && !fgsAlive) {
                Log.d(TAG, "All monitored processes died. Stopping.");
                running = false;
                return;
            }

            handler.postDelayed(this, ALLOCATION_INTERVAL);
        }
    };

    private void allocateMemory() {
        allocateNativeMemory(ALLOCATION_SIZE);
        totalAllocated += ALLOCATION_SIZE;
        updateStatusUI();
        Log.d(TAG, "Allocated another 100MB, total: " + totalAllocated);
    }

    private void startCachedProcess() {
        Log.d(TAG, "Starting cached process...");
        Intent intent = new Intent("com.android.kswapdlmkdlab.ACTION_START_CACHED");
        intent.setComponent(new ComponentName(this, CachedReceiver.class));
        intent.putExtra(CachedReceiver.EXTRA_ALLOCATE_SIZE, SUBPROCESS_ALLOCATION_SIZE);
        sendBroadcast(intent);

        Intent serviceIntent = new Intent(this, CachedService.class);
        bindService(serviceIntent, cachedConnection, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
    }

    private void startLabService() {
        Log.d(TAG, "Starting service...");
        Intent intent = new Intent(this, LabService.class);
        intent.putExtra(LabService.EXTRA_ALLOCATE_SIZE, SUBPROCESS_ALLOCATION_SIZE);
        startService(intent);

        bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
    }

    private void startLabForegroundService() {
        Log.d(TAG, "Starting foreground service...");
        Intent intent = new Intent(this, LabForegroundService.class);
        intent.putExtra(LabForegroundService.EXTRA_ALLOCATE_SIZE, SUBPROCESS_ALLOCATION_SIZE);
        startForegroundService(intent);

        bindService(intent, fgsConnection, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
    }
}
