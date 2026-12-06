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

import android.app.ActivityOptions
import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.widget.Button
import android.widget.RadioButton
import android.widget.RadioGroup
import androidx.appcompat.app.AppCompatActivity

class SizeConstraintMenuActivity : AppCompatActivity() {
    companion object {
        var instance: SizeConstraintMenuActivity? = null
        var lastLaunchedTaskId: Int = -1
            set(value) {
                field = value
                instance?.runOnUiThread { instance?.updateLastTaskState() }
            }
    }

    private lateinit var rbLastTask: RadioButton

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        instance = this
        setContentView(R.layout.activity_size_constraint_menu)

        val rgResizable = findViewById<RadioGroup>(R.id.rg_resizable)
        val rgAspectRatio = findViewById<RadioGroup>(R.id.rg_aspect_ratio)
        val rgOrientation = findViewById<RadioGroup>(R.id.rg_orientation)
        val rgTaskAffirmation = findViewById<RadioGroup>(R.id.rg_task_affirmation)
        rbLastTask = findViewById(R.id.rb_last_task)
        val btnLaunch = findViewById<Button>(R.id.btn_launch)

        btnLaunch.setOnClickListener {
            val isResizable = rgResizable.checkedRadioButtonId == R.id.rb_resizable_true
            val arOption = rgAspectRatio.checkedRadioButtonId
            val oriOption = rgOrientation.checkedRadioButtonId

            // Determine the target class based on Resizability, Aspect Ratio, and Orientation
            val targetClass =
                when (isResizable) {
                    true ->
                        when (arOption) {
                            R.id.rb_ar_min ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait -> TargetResizableMinPortrait::class.java
                                    R.id.rb_ori_landscape -> TargetResizableMinLandscape::class.java
                                    else -> TargetResizableMinUnspecified::class.java
                                }
                            R.id.rb_ar_max ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait -> TargetResizableMaxPortrait::class.java
                                    R.id.rb_ori_landscape -> TargetResizableMaxLandscape::class.java
                                    else -> TargetResizableMaxUnspecified::class.java
                                }
                            else ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait -> TargetResizableNonePortrait::class.java
                                    R.id.rb_ori_landscape ->
                                        TargetResizableNoneLandscape::class.java
                                    else -> TargetResizableNoneUnspecified::class.java
                                }
                        }
                    false ->
                        when (arOption) {
                            R.id.rb_ar_min ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait -> TargetUnresizableMinPortrait::class.java
                                    R.id.rb_ori_landscape ->
                                        TargetUnresizableMinLandscape::class.java
                                    else -> TargetUnresizableMinUnspecified::class.java
                                }
                            R.id.rb_ar_max ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait -> TargetUnresizableMaxPortrait::class.java
                                    R.id.rb_ori_landscape ->
                                        TargetUnresizableMaxLandscape::class.java
                                    else -> TargetUnresizableMaxUnspecified::class.java
                                }
                            else ->
                                when (oriOption) {
                                    R.id.rb_ori_portrait ->
                                        TargetUnresizableNonePortrait::class.java
                                    R.id.rb_ori_landscape ->
                                        TargetUnresizableNoneLandscape::class.java
                                    else -> TargetUnresizableNoneUnspecified::class.java
                                }
                        }
                }

            // Determine Orientation Extra (for backward compatibility / overriding in onCreate)
            val orientation =
                when (oriOption) {
                    R.id.rb_ori_portrait -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    R.id.rb_ori_landscape -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                    else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }

            val isLastTask = rgTaskAffirmation.checkedRadioButtonId == R.id.rb_last_task
            val options =
                if (isLastTask && lastLaunchedTaskId != -1) {
                    ActivityOptions.makeBasic()
                        .apply { launchTaskId = lastLaunchedTaskId }
                        .toBundle()
                } else null

            val intent =
                Intent(this, targetClass).apply {
                    if (!isLastTask) {
                        addFlags(
                            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK
                        )
                    }
                    // Add a unique action to ensure ActivityStarter treats this as a different
                    // intent
                    // filter and forces adding a new activity instance even if the target class
                    // matches
                    // the root activity of the existing task.
                    action = "ACTION_LAUNCH_" + System.currentTimeMillis()

                    putExtra("EXTRA_ORIENTATION", orientation)
                }
            startActivity(intent, options)
        }
    }

    override fun onResume() {
        super.onResume()
        updateLastTaskState()
    }

    override fun onDestroy() {
        super.onDestroy()
        if (instance == this) {
            instance = null
        }
    }

    fun updateLastTaskState() {
        if (lastLaunchedTaskId != -1) {
            rbLastTask.isEnabled = true
            rbLastTask.text = "Launch in Last Launched Task (ID: $lastLaunchedTaskId)"
        } else {
            rbLastTask.isEnabled = false
            rbLastTask.text = "Launch in Last Launched Task"
        }
    }
}
