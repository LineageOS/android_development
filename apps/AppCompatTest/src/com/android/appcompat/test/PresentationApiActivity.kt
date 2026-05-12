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

import android.app.Presentation
import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Bundle
import android.view.Display
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

class PresentationApiActivity : AppCompatActivity() {

    private lateinit var displayManager: DisplayManager
    private var currentPresentation: Presentation? = null

    private lateinit var displayDropdown: Spinner
    private lateinit var tvDisplayInfo: TextView
    private var selectedDisplayIndex: Int = -1

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_presentation_api)

        displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager

        displayDropdown = findViewById(R.id.display_spinner)
        tvDisplayInfo = findViewById(R.id.tv_display_info)

        findViewById<Button>(R.id.btn_show_presentation).setOnClickListener {
            val selectedDisplay = getSelectedDisplay()
            if (selectedDisplay != null) {
                showPresentation(selectedDisplay)
            } else {
                Toast.makeText(this, "No valid display selected", Toast.LENGTH_SHORT).show()
            }
        }

        findViewById<Button>(R.id.btn_dismiss_presentation).setOnClickListener {
            currentPresentation?.dismiss()
            currentPresentation = null
            Toast.makeText(this, "Presentation dismissed", Toast.LENGTH_SHORT).show()
            updateDisplayInfo()
        }

        findViewById<Button>(R.id.btn_refresh_info).setOnClickListener {
            populateDisplays()
            updateDisplayInfo()
            Toast.makeText(this, "Refreshed", Toast.LENGTH_SHORT).show()
        }

        displayDropdown.onItemSelectedListener =
            object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(
                    parent: AdapterView<*>?,
                    view: View?,
                    position: Int,
                    id: Long,
                ) {
                    selectedDisplayIndex = position
                    updateDisplayInfo()
                }

                override fun onNothingSelected(parent: AdapterView<*>?) {}
            }

        populateDisplays()
    }

    private fun populateDisplays() {
        val displays = displayManager.displays
        val displayNames = displays.map { "${it.displayId}: ${it.name}" }

        val adapter =
            ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, displayNames)
        displayDropdown.adapter = adapter

        if (selectedDisplayIndex == -1 && displays.isNotEmpty()) {
            selectedDisplayIndex = 0
            displayDropdown.setSelection(0)
            updateDisplayInfo()
        }
    }

    private fun getSelectedDisplay(): Display? {
        val displays = displayManager.displays
        return if (selectedDisplayIndex in displays.indices) {
            displays[selectedDisplayIndex]
        } else null
    }

    private fun updateDisplayInfo() {
        val display = getSelectedDisplay()
        if (display == null) {
            tvDisplayInfo.text = "No display selected."
            return
        }

        val hasPresentationFlag = (display.flags and Display.FLAG_PRESENTATION) != 0
        val isPrivate = (display.flags and Display.FLAG_PRIVATE) != 0
        val isSecure = (display.flags and Display.FLAG_SECURE) != 0

        val stateStr =
            when (display.state) {
                Display.STATE_OFF -> "OFF"
                Display.STATE_ON -> "ON"
                Display.STATE_VR -> "VR"
                Display.STATE_DOZE -> "DOZE"
                Display.STATE_DOZE_SUSPEND -> "DOZE_SUSPEND"
                Display.STATE_UNKNOWN -> "UNKNOWN"
                else -> display.state.toString()
            }

        val metrics = android.util.DisplayMetrics()
        display.getRealMetrics(metrics)

        val info = buildString {
            appendLine("=== Display ${display.displayId} ===")
            appendLine("Name: ${display.name}")
            appendLine("State: $stateStr")
            appendLine("Size: ${metrics.widthPixels}x${metrics.heightPixels}")
            appendLine("Density: ${metrics.densityDpi} dpi")
            appendLine()
            appendLine("=== Flags ===")
            appendLine("FLAG_PRESENTATION: $hasPresentationFlag")
            appendLine("FLAG_PRIVATE: $isPrivate")
            appendLine("FLAG_SECURE: $isSecure")
            appendLine("Raw Flags: ${display.flags}")
            appendLine()
            appendLine("=== Presentation Status ===")
            val isPresentingHere = currentPresentation?.display?.displayId == display.displayId
            appendLine("Active Presentation: $isPresentingHere")
        }
        tvDisplayInfo.text = info
    }

    private fun showPresentation(display: Display) {
        currentPresentation?.dismiss()
        try {
            val presentation =
                object : Presentation(this, display) {
                    override fun onCreate(savedInstanceState: Bundle?) {
                        super.onCreate(savedInstanceState)
                        val textView =
                            TextView(context).apply {
                                text = "This is a Presentation on Display ${display.displayId}"
                                textSize = 24f
                                gravity = Gravity.CENTER
                            }
                        setContentView(
                            textView,
                            ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT,
                            ),
                        )
                    }
                }
            presentation.show()
            currentPresentation = presentation
            updateDisplayInfo()
        } catch (e: Exception) {
            Toast.makeText(this, "Failed to show presentation: ${e.message}", Toast.LENGTH_LONG)
                .show()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        currentPresentation?.dismiss()
    }
}
