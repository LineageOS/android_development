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

package com.google.android.performance.bitmapstress

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.Fragment
import androidx.viewpager2.adapter.FragmentStateAdapter
import androidx.viewpager2.widget.ViewPager2
import com.google.android.material.tabs.TabLayout
import com.google.android.material.tabs.TabLayoutMediator

class MainActivity : AppCompatActivity() {

  companion object {
    const val CHANNEL_ID = "bitmap_stress_test_channel"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(R.layout.activity_main)

    val viewPager = findViewById<ViewPager2>(R.id.viewPager)
    val tabLayout = findViewById<TabLayout>(R.id.tabLayout)

    viewPager.adapter =
      object : FragmentStateAdapter(this) {
        override fun getItemCount(): Int = 4

        override fun createFragment(position: Int): Fragment {
          return when (position) {
            0 -> StressFragment.newInstance(StressFragment.SCENARIO_MEDIA)
            1 -> StressFragment.newInstance(StressFragment.SCENARIO_MESSAGING)
            2 -> StressFragment.newInstance(StressFragment.SCENARIO_BIGPIC)
            3 -> StressFragment.newInstance(StressFragment.SCENARIO_PERSON)
            else -> throw IllegalStateException("Invalid position")
          }
        }
      }

    TabLayoutMediator(tabLayout, viewPager) { tab, position ->
        tab.text =
          when (position) {
            0 -> getString(R.string.media_title)
            1 -> getString(R.string.messaging_title)
            2 -> getString(R.string.bigpic_title)
            3 -> getString(R.string.person_title)
            else -> null
          }
      }
      .attach()

    requestPermissions()
    createNotificationChannel()
  }

  private fun requestPermissions() {
    if (
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
        PackageManager.PERMISSION_GRANTED
    ) {
      requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }
  }

  private fun createNotificationChannel() {
    val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel =
      NotificationChannel(CHANNEL_ID, "Bitmap Stress Test", NotificationManager.IMPORTANCE_HIGH)
    channel.description = "Channel for systematic stress evaluation"
    notificationManager.createNotificationChannel(channel)
  }
}
