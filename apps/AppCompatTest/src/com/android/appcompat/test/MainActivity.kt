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

import android.content.Intent
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.ListView
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {

    enum class Feature(val title: String) {
        SIZE_CONSTRAINTS("Size Constraints"),
        PRESENTATION_API("Presentation API"),
        MODAL_SECURITY("Modal Security"),
        DESKTOP_CAPTION("Desktop Caption"),
        VIRTUAL_DISPLAY("Virtual Display");

        override fun toString(): String = title
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val features = Feature.values()

        val listView = findViewById<ListView>(R.id.list_view)
        listView.adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, features)
        listView.setOnItemClickListener { _, _, position, _ ->
            when (features[position]) {
                Feature.PRESENTATION_API -> {
                    startActivity(Intent(this, PresentationApiActivity::class.java))
                }
                Feature.MODAL_SECURITY -> {
                    startActivity(Intent(this, ModalSecurityActivity::class.java))
                }
                Feature.SIZE_CONSTRAINTS -> {
                    startActivity(Intent(this, SizeConstraintMenuActivity::class.java))
                }
                Feature.DESKTOP_CAPTION -> {
                    startActivity(Intent(this, DesktopCaptionCompatMenuActivity::class.java))
                }
                Feature.VIRTUAL_DISPLAY -> {
                    startActivity(Intent(this, PresentationVirtualDisplayActivity::class.java))
                }
            }
        }
    }
}
