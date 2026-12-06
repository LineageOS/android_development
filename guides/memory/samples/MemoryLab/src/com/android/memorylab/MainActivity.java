/**
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under the
 * License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the specific language governing
 * permissions and limitations under the License.
 */

package com.android.memorylab;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.ServiceConnection;
import android.graphics.Bitmap;
import android.hardware.HardwareBuffer;
import android.os.Bundle;
import android.os.IBinder;
import android.os.RemoteException;
import android.util.Log;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private static final int TEST_FILE_SIZE_MB = 500;
    private List<byte[]> mJavaAllocations = new ArrayList<>();
    private List<Bitmap> mBitmaps = new ArrayList<>();
    private List<HardwareBuffer> mHardwareBuffers = new ArrayList<>();
    private List<Thread> mThreads = new ArrayList<>();
    private IMyService mRemoteService;
    private TextView mStatusText;

    private static final String TAG = "MemoryLab";

    static {
        System.loadLibrary("memorylab_jni");
    }

    private native void nativeAllocate(int megabytes);
    private native void nativeAllocateCompressible(int megabytes);
    private native void nativeAllocateConstant(int megabytes, int value);
    private native void nativeFreeAll();
    private native void nativeMmap(int megabytes);
    private native void nativeCreateFile(String path, int megabytes);
    private native void nativeMmapFile(String path, int megabytes);
    private native void nativeThrashMmap(int iterations);
    private native void nativeConsumeStack(int kilobytes);

    private String getTestFilePath() {
        return new File(getFilesDir(), "thrash_test.bin").getAbsolutePath();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        mStatusText = findViewById(R.id.status_text);

        checkHistoricalOom();
        updateStatus();

        IntentFilter filter = new IntentFilter();
        filter.addAction("com.android.memorylab.ALLOC_JAVA");
        filter.addAction("com.android.memorylab.CHURN_JAVA");
        filter.addAction("com.android.memorylab.ALLOC_NATIVE");
        filter.addAction("com.android.memorylab.ALLOC_COMPRESSIBLE");
        filter.addAction("com.android.memorylab.ALLOC_ZEROS");
        filter.addAction("com.android.memorylab.ALLOC_ONES");
        filter.addAction("com.android.memorylab.ALLOC_DMABUF");
        filter.addAction("com.android.memorylab.LEAK_ACTIVITY");
        filter.addAction("com.android.memorylab.LEAK_BINDER");
        filter.addAction("com.android.memorylab.LEAK_BITMAP");
        filter.addAction("com.android.memorylab.MMAP");
        filter.addAction("com.android.memorylab.CREATE_FILE");
        filter.addAction("com.android.memorylab.MMAP_FILE");
        filter.addAction("com.android.memorylab.THRASH_FILE");
        filter.addAction("com.android.memorylab.CREATE_THREADS");
        filter.addAction("com.android.memorylab.DESTROY_THREADS");
        filter.addAction("com.android.memorylab.FREE_ALL");
        registerReceiver(mReceiver, filter, Context.RECEIVER_EXPORTED);

        findViewById(R.id.btn_alloc_java).setOnClickListener(v -> allocateJava());
        findViewById(R.id.btn_churn_java).setOnClickListener(v -> churnJava());
        findViewById(R.id.btn_alloc_native).setOnClickListener(v -> allocateNative());
        findViewById(R.id.btn_alloc_zeros).setOnClickListener(v -> allocateZeros());
        findViewById(R.id.btn_alloc_ones).setOnClickListener(v -> allocateOnes());
        findViewById(R.id.btn_alloc_compressible).setOnClickListener(v -> allocateCompressible());
        findViewById(R.id.btn_alloc_dmabuf).setOnClickListener(v -> allocateDmaBuf());
        findViewById(R.id.btn_leak_activity).setOnClickListener(v -> leakActivity());
        findViewById(R.id.btn_leak_binder).setOnClickListener(v -> leakBinder());
        findViewById(R.id.btn_leak_bitmap).setOnClickListener(v -> allocateBitmaps());
        findViewById(R.id.btn_mmap).setOnClickListener(v -> nativeMmap());

        findViewById(R.id.btn_webview).setOnClickListener(v -> {
            Intent intent = new Intent(this, WebViewActivity.class);
            startActivity(intent);
        });
        findViewById(R.id.btn_webview_leak).setOnClickListener(v -> {
            Intent intent = new Intent(this, WebViewActivity.class);
            intent.putExtra("leak_enabled", true);
            intent.putExtra("auto_finish", true);
            startActivity(intent);
        });

        Button btnCreateFile = findViewById(R.id.btn_create_file);
        btnCreateFile.setText("Create Test File (" + TEST_FILE_SIZE_MB + "MB)");
        btnCreateFile.setOnClickListener(v -> {
            nativeCreateFile(getTestFilePath(), TEST_FILE_SIZE_MB);
            updateStatus();
        });

        Button btnMmapFile = findViewById(R.id.btn_mmap_file);
        btnMmapFile.setText("Mmap thrash_test.bin (" + TEST_FILE_SIZE_MB + "MB File-backed)");
        btnMmapFile.setOnClickListener(v -> mmapFile());

        findViewById(R.id.btn_thrash_file).setOnClickListener(v -> thrashFile());
        findViewById(R.id.btn_create_threads).setOnClickListener(v -> createThreads());
        findViewById(R.id.btn_destroy_threads).setOnClickListener(v -> destroyThreads());

        findViewById(R.id.btn_free_all).setOnClickListener(v -> freeAll());

        findViewById(R.id.btn_gc).setOnClickListener(v -> {
            System.gc();
            updateStatus();
        });
    }

    private void allocateJava() {
        byte[] allocation = new byte[10 * 1024 * 1024]; // 10MB
        for (int i = 0; i < allocation.length; i += 4096) {
            allocation[i] = (byte) (i % 256);
        }
        mJavaAllocations.add(allocation);
        updateStatus();
    }

    private void churnJava() {
        generateAllocationChurn();
    }

    private void allocateNative() {
        nativeAllocate(1000); // 1GB
        updateStatus();
    }

    private void allocateCompressible() {
        nativeAllocateCompressible(1000); // 1GB
        updateStatus();
    }

    private void allocateZeros() {
        nativeAllocateConstant(1000, 0); // 1GB of 0x00
        updateStatus();
    }

    private void allocateOnes() {
        nativeAllocateConstant(1000, 0xFF); // 1GB of 0xFF
        updateStatus();
    }

    private void allocateDmaBuf() {
        HardwareBuffer hb = HardwareBuffer.create(2000, 2000, HardwareBuffer.RGBA_8888, 1, HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE);
        mHardwareBuffers.add(hb);
        updateStatus();
    }

    private void leakActivity() {
        startActivity(new Intent(MainActivity.this, LeakedActivity.class));
    }

    private void leakBinder() {
        Intent intent = new Intent(this, RemoteService.class);
        bindService(intent, mConnection, Context.BIND_AUTO_CREATE);
    }

    private void allocateBitmaps() {
        Bitmap bmp1 = Bitmap.createBitmap(1600, 1600, Bitmap.Config.ARGB_8888);
        bmp1.eraseColor(android.graphics.Color.RED);
        mBitmaps.add(bmp1);

        Bitmap bmp2 = Bitmap.createBitmap(1600, 1600, Bitmap.Config.ARGB_8888);
        bmp2.eraseColor(android.graphics.Color.RED);
        mBitmaps.add(bmp2);
        updateStatus();
    }

    private void nativeMmap() {
        nativeMmap(10); // 10MB
        updateStatus();
    }

    private void mmapFile() {
        // Mmap our own custom file
        nativeMmapFile(getTestFilePath(), TEST_FILE_SIZE_MB);
        updateStatus();
    }

    private void thrashFile() {
        new Thread(() -> {
            nativeThrashMmap(100);
            runOnUiThread(() -> updateStatus());
        }, "FileThrashingThread").start();
    }

    private void createThreads() {
        new Thread(() -> {
            for (int i = 0; i < 100; i++) {
                Thread t = new Thread(() -> {
                    nativeConsumeStack(10); // 10 KB
                    while (!Thread.currentThread().isInterrupted()) {
                        try {
                            Thread.sleep(1000);
                        } catch (InterruptedException e) {
                            break;
                        }
                    }
                }, "LeakedThread-" + mThreads.size());
                t.start();
                mThreads.add(t);
            }
            runOnUiThread(() -> updateStatus());
        }, "ThreadCreationThread").start();
    }


    private void destroyThreads() {
        new Thread(() -> {
            for (Thread t : mThreads) {
                t.interrupt();
            }
            for (Thread t : mThreads) {
                try {
                    t.join();
                } catch (InterruptedException e) {
                    Log.e(TAG, "Interrupted while joining thread", e);
                }
            }
            mThreads.clear();
            runOnUiThread(() -> updateStatus());
        }, "ThreadDestructionThread").start();
    }

    private void freeAll() {
        mJavaAllocations.clear();
        mBitmaps.clear();
        for (HardwareBuffer hb : mHardwareBuffers) {
            hb.close();
        }
        mHardwareBuffers.clear();
        if (mRemoteService != null) {
            unbindService(mConnection);
            mRemoteService = null;
        }
        nativeFreeAll();
        updateStatus();
    }

    private void updateStatus() {
        ActivityManager am = getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);

        String status = "PID: " + android.os.Process.myPid() + "\n"
                + "Java Allocations: " + mJavaAllocations.size() * 10 + " MB\n"
                + "Bitmaps: " + mBitmaps.size() + "\n"
                + "HardwareBuffers: " + mHardwareBuffers.size() + "\n"
                + "Threads: " + mThreads.size() + "\n"
                + "System Free: " + mi.availMem / (1024 * 1024) + " MB\n"
                + "Low Memory: " + mi.lowMemory;
        mStatusText.setText(status);
    }

    private void checkHistoricalOom() {
        ActivityManager am = getSystemService(ActivityManager.class);
        List<ApplicationExitInfo> exits = am.getHistoricalProcessExitReasons(null, 0, 1);
        if (!exits.isEmpty()) {
            ApplicationExitInfo exit = exits.get(0);
            if (exit.getReason() == ApplicationExitInfo.REASON_LOW_MEMORY) {
                Log.w(TAG, "Process was previously killed by LMK!");
            }
        }
    }

    private final ServiceConnection mConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            mRemoteService = IMyService.Stub.asInterface(service);
            try {
                mRemoteService.registerCallback(new IMyCallback.Stub() {
                    @Override
                    public void onEvent() {
                        Log.i(TAG, "Received callback onEvent");
                    }
                });
            } catch (RemoteException e) {
                Log.e(TAG, "Remote exception during bind", e);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            mRemoteService = null;
        }
    };

    private final BroadcastReceiver mReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            if ("com.android.memorylab.ALLOC_JAVA".equals(action)) {
                allocateJava();
            } else if ("com.android.memorylab.CHURN_JAVA".equals(action)) {
                churnJava();
            } else if ("com.android.memorylab.ALLOC_NATIVE".equals(action)) {
                allocateNative();
            } else if ("com.android.memorylab.ALLOC_COMPRESSIBLE".equals(action)) {
                allocateCompressible();
            } else if ("com.android.memorylab.ALLOC_ZEROS".equals(action)) {
                allocateZeros();
            } else if ("com.android.memorylab.ALLOC_ONES".equals(action)) {
                allocateOnes();
            } else if ("com.android.memorylab.ALLOC_DMABUF".equals(action)) {
                allocateDmaBuf();
            } else if ("com.android.memorylab.LEAK_ACTIVITY".equals(action)) {
                leakActivity();
            } else if ("com.android.memorylab.LEAK_BINDER".equals(action)) {
                leakBinder();
            } else if ("com.android.memorylab.LEAK_BITMAP".equals(action)) {
                allocateBitmaps();
            } else if ("com.android.memorylab.MMAP".equals(action)) {
                nativeMmap();
            } else if ("com.android.memorylab.CREATE_FILE".equals(action)) {
                nativeCreateFile(getTestFilePath(), TEST_FILE_SIZE_MB);
                updateStatus();
            } else if ("com.android.memorylab.MMAP_FILE".equals(action)) {
                mmapFile();
            } else if ("com.android.memorylab.THRASH_FILE".equals(action)) {
                thrashFile();
            } else if ("com.android.memorylab.CREATE_THREADS".equals(action)) {
                createThreads();
            } else if ("com.android.memorylab.DESTROY_THREADS".equals(action)) {
                destroyThreads();
            } else if ("com.android.memorylab.FREE_ALL".equals(action)) {
                freeAll();
            }
        }
    };

    @Override
    protected void onDestroy() {
        super.onDestroy();
        unregisterReceiver(mReceiver);
    }

    public volatile byte[] mGarbageSink;

    private void generateAllocationChurn() {
        new Thread(() -> {
            while (!Thread.currentThread().isInterrupted()) {
                byte[] churn = new byte[1024 * 1024]; // 1MB
                for (int i = 0; i < churn.length; i += 4096) {
                    churn[i] = (byte) (i % 256);
                }
                mGarbageSink = churn;
                try {
                    Thread.sleep(10);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }, "AllocationChurnThread").start();
    }
}
