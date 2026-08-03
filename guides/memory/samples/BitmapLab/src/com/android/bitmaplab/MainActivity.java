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

package com.android.bitmaplab;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Parcel;
import android.os.Trace;
import android.widget.ImageView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private static final String CHANNEL_ID = "bitmap_lab_channel";
    private static final int REQUEST_CODE_POST_NOTIFICATIONS = 101;
    private List<Bitmap> mBitmaps = new ArrayList<>();
    private ImageView mImgPreview;
    private TextView mTvStatus;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        // Register with Perfetto SDK to enable native Bitmap slices with track events.
        // This process handles both Java and native category registration.
        Trace.registerWithPerfetto();

        createNotificationChannel();

        mImgPreview = findViewById(R.id.img_preview);
        mTvStatus = findViewById(R.id.tv_status);

        findViewById(R.id.btn_allocate_8888).setOnClickListener(
                v -> allocateBitmap(Bitmap.Config.ARGB_8888, 10 * 1024 * 1024));
        findViewById(R.id.btn_allocate_565).setOnClickListener(
                v -> allocateBitmap(Bitmap.Config.RGB_565, 10 * 1024 * 1024));
        findViewById(R.id.btn_allocate_hardware).setOnClickListener(
                v -> allocateHardwareBitmap(10 * 1024 * 1024));
        findViewById(R.id.btn_allocate_shared).setOnClickListener(
                v -> allocateSharedBitmap(10 * 1024 * 1024));
        findViewById(R.id.btn_clear_bitmaps).setOnClickListener(v -> clearBitmaps());
        findViewById(R.id.btn_parcel_bitmap).setOnClickListener(v -> {
            Trace.beginSection("BitmapLab_parcelUnparcel");
            parcelUnparcelTest();
            Trace.endSection();
        });
        findViewById(R.id.btn_post_notification).setOnClickListener(v -> {
            Trace.beginSection("BitmapLab_postNotification");
            postNotificationWithBitmap();
            Trace.endSection();
        });
    }

    private void createNotificationChannel() {
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID,
                "Bitmap Lab Notifications", NotificationManager.IMPORTANCE_DEFAULT);
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(channel);
    }

    private void postNotificationWithBitmap() {
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    REQUEST_CODE_POST_NOTIFICATIONS);
            return;
        }

        if (mBitmaps.isEmpty()) {
            allocateBitmap(Bitmap.Config.ARGB_8888, 5 * 1024 * 1024);
        }
        Bitmap b = mBitmaps.get(mBitmaps.size() - 1);

        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_gallery)
                .setContentTitle("Bitmap Lab")
                .setContentText("Check out this bitmap!")
                .setLargeIcon(b)
                .setStyle(new Notification.BigPictureStyle().bigPicture(b));

        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.notify(1, builder.build());
        updateStatus("Posted notification with " + (b.getByteCount() / 1024 / 1024) + "MB bitmap");
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CODE_POST_NOTIFICATIONS && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            postNotificationWithBitmap();
        }
    }

    private void allocateBitmap(Bitmap.Config config, int bytes) {
        int bpp = (config == Bitmap.Config.ARGB_8888) ? 4 : 2;
        int numPixels = bytes / bpp;
        int width = (int) Math.sqrt(numPixels);
        int height = numPixels / width;

        try {
            Bitmap bitmap = Bitmap.createBitmap(width, height, config);
            Canvas canvas = new Canvas(bitmap);
            canvas.drawColor(Color.BLUE);
            mBitmaps.add(bitmap);
            mImgPreview.setImageBitmap(bitmap);
            updateStatus("Allocated " + (bitmap.getByteCount() / 1024 / 1024) + "MB " + config);
        } catch (OutOfMemoryError e) {
            updateStatus("OOM allocating " + config);
        }
    }

    private void allocateHardwareBitmap(int bytes) {
        // First allocate as 8888 then copy to HARDWARE
        int width = 1024;
        int height = bytes / (width * 4);
        Bitmap temp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(temp);
        canvas.drawColor(Color.GREEN);

        Bitmap hwBitmap = temp.copy(Bitmap.Config.HARDWARE, false);
        temp.recycle();

        mBitmaps.add(hwBitmap);
        mImgPreview.setImageBitmap(hwBitmap);
        updateStatus("Allocated " + (hwBitmap.getByteCount() / 1024 / 1024) + "MB HARDWARE");
    }

    private void allocateSharedBitmap(int bytes) {
        // Shared bitmaps are often created when transferring via Binder or explicitly using ashmem.
        // For simplicity, we'll create a large enough bitmap and "prepare" it as if it were to be shared.
        // On modern Android, large bitmaps automatically use ashmem/memfd when parceled.
        int width = 1024;
        int height = bytes / (width * 4);
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        canvas.drawColor(Color.RED);

        // We can force it into shared memory by parceling it and then unparceling it.
        Parcel parcel = Parcel.obtain();
        bitmap.writeToParcel(parcel, 0);
        parcel.setDataPosition(0);
        Bitmap sharedBitmap = Bitmap.CREATOR.createFromParcel(parcel);
        parcel.recycle();

        mBitmaps.add(sharedBitmap);
        mImgPreview.setImageBitmap(sharedBitmap);
        updateStatus("Allocated " + (sharedBitmap.getByteCount() / 1024 / 1024) + "MB Shared");
    }

    private void parcelUnparcelTest() {
        if (mBitmaps.isEmpty()) {
            allocateBitmap(Bitmap.Config.ARGB_8888, 5 * 1024 * 1024);
        }
        Bitmap b = mBitmaps.get(mBitmaps.size() - 1);
        Parcel p = Parcel.obtain();
        try {
            b.writeToParcel(p, 0);
            p.setDataPosition(0);
            Bitmap b2 = Bitmap.CREATOR.createFromParcel(p);
            mBitmaps.add(b2);
            updateStatus("Parceled/Unparceled " + (b2.getByteCount() / 1024 / 1024) + "MB bitmap");
        } finally {
            p.recycle();
        }
    }

    private void clearBitmaps() {
        for (Bitmap b : mBitmaps) {
            b.recycle();
        }
        mBitmaps.clear();
        mImgPreview.setImageBitmap(null);
        updateStatus("Cleared all bitmaps");
    }

    private void updateStatus(String status) {
        mTvStatus.setText("Status: " + status);
    }
}
