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

class DesktopCaptionCompatMenuActivity : AppCompatActivity() {

    enum class Feature(val title: String, val activityClass: Class<*>) {
        EDGE_TO_EDGE(
            "Fully responsive edge-to-edge app",
            DesktopCaptionEdgeToEdgeActivity::class.java,
        ),
        NATIVE_RESIZABLE(
            "Natively drawn resizable app",
            DesktopCaptionNativeResizableActivity::class.java,
        ),
        NATIVE_UNRESIZABLE(
            "Natively drawn unresizable landscape app",
            DesktopCaptionNativeUnresizableActivity::class.java,
        );

        override fun toString(): String = title
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val listView = ListView(this)
        val features = Feature.values()

        listView.adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, features)
        listView.setOnItemClickListener { _, _, position, _ ->
            val intent =
                Intent(this, features[position].activityClass).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                }
            startActivity(intent)
        }

        setContentView(listView)
    }
}
