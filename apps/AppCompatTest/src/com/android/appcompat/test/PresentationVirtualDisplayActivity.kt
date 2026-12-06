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

package com.android.appcompat.test

import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.Button
import android.widget.CheckBox
import android.widget.ImageView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.createBitmap

class PresentationVirtualDisplayActivity : AppCompatActivity() {

    private lateinit var displayManager: DisplayManager
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null

    private lateinit var btnCreateVd: Button
    private lateinit var btnDestroyVd: Button
    private lateinit var imgCaptured: ImageView

    private lateinit var cbPublic: CheckBox
    private lateinit var cbOwnContentOnly: CheckBox
    private lateinit var cbPresentation: CheckBox
    private lateinit var cbSecure: CheckBox
    private lateinit var cbAutoMirror: CheckBox

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_presentation_virtual_display)

        displayManager = getSystemService(DISPLAY_SERVICE) as DisplayManager

        btnCreateVd = findViewById(R.id.btn_create_vd)
        btnDestroyVd = findViewById(R.id.btn_destroy_vd)
        imgCaptured = findViewById(R.id.img_captured)

        cbPublic = findViewById(R.id.cb_public)
        cbOwnContentOnly = findViewById(R.id.cb_own_content_only)
        cbPresentation = findViewById(R.id.cb_presentation)
        cbSecure = findViewById(R.id.cb_secure)
        cbAutoMirror = findViewById(R.id.cb_auto_mirror)

        btnCreateVd.setOnClickListener { createVirtualDisplay() }
        btnDestroyVd.setOnClickListener { destroyVirtualDisplay() }
    }

    private fun createVirtualDisplay() {
        if (virtualDisplay != null) return

        val width = 720
        val height = 1280

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        imageReader?.setOnImageAvailableListener(
            { reader ->
                val image = reader.acquireLatestImage()
                if (image != null) {
                    val planes = image.planes
                    val buffer = planes[0].buffer
                    val pixelStride = planes[0].pixelStride
                    val rowStride = planes[0].rowStride
                    val rowPadding = rowStride - pixelStride * width

                    val bitmap =
                        createBitmap(
                            width + rowPadding / pixelStride,
                            height,
                            Bitmap.Config.ARGB_8888,
                        )
                    bitmap.copyPixelsFromBuffer(buffer)
                    image.close()

                    Handler(Looper.getMainLooper()).post { imgCaptured.setImageBitmap(bitmap) }
                }
            },
            null,
        )

        var flags = 0
        if (cbPublic.isChecked) flags = flags or DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
        if (cbOwnContentOnly.isChecked)
            flags = flags or DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
        if (cbPresentation.isChecked)
            flags = flags or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
        if (cbSecure.isChecked) flags = flags or DisplayManager.VIRTUAL_DISPLAY_FLAG_SECURE
        if (cbAutoMirror.isChecked) flags = flags or DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR

        try {
            virtualDisplay =
                displayManager.createVirtualDisplay(
                    "Virtual_Display",
                    width,
                    height,
                    320,
                    imageReader?.surface,
                    flags,
                    null,
                    null,
                )
            Toast.makeText(this, "Virtual display created!", Toast.LENGTH_SHORT).show()
            btnCreateVd.isEnabled = false
            btnDestroyVd.isEnabled = true
        } catch (e: Exception) {
            Toast.makeText(this, "Failed: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    private fun destroyVirtualDisplay() {
        virtualDisplay?.release()
        virtualDisplay = null
        imageReader?.close()
        imageReader = null

        btnCreateVd.isEnabled = true
        btnDestroyVd.isEnabled = false
        imgCaptured.setImageBitmap(null)
    }

    override fun onDestroy() {
        super.onDestroy()
        destroyVirtualDisplay()
    }
}
