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

package com.android.development.apps.crossdevice.demo.protectedservice

import android.os.Bundle
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModelProvider
import dagger.hilt.android.AndroidEntryPoint

/** Main activity for ProtectedServiceDemo providing log viewing and masquerade configuration UI. */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {
    private val startTab = mutableStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        startTab.value = intent.getIntExtra("START_TAB", 0)

        val recipientViewModel = ViewModelProvider(this).get(RecipientViewModel::class.java)
        val masqueradeViewModel = ViewModelProvider(this).get(MasqueradeViewModel::class.java)

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    MainScreen(recipientViewModel, masqueradeViewModel, startTab.value)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)

        setIntent(intent)
        startTab.value = intent.getIntExtra("START_TAB", 0)
    }
}

@Composable
fun MainScreen(
    recipientViewModel: RecipientViewModel,
    masqueradeViewModel: MasqueradeViewModel,
    startTab: Int
) {
    var selectedTab by remember(startTab) { mutableStateOf(startTab) }
    val tabs = listOf("Service Status", "Masquerade Config")

    Column(modifier = Modifier.fillMaxSize().systemBarsPadding()) {
        Text(
            text = "Protected Service Demo",
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier
                .padding(vertical = 16.dp)
                .align(Alignment.CenterHorizontally)
        )
        TabRow(selectedTabIndex = selectedTab) {
            tabs.forEachIndexed { index, title ->
                Tab(
                    selected = selectedTab == index,
                    onClick = { selectedTab = index },
                    text = { Text(title) }
                )
            }
        }

        when (selectedTab) {
            0 -> ServiceStatusScreen(recipientViewModel)
            1 -> MasqueradeConfigScreen(masqueradeViewModel)
        }
    }
}

@Composable
fun ServiceStatusScreen(viewModel: RecipientViewModel) {
    val lastAuthResult by viewModel.lastAuthResult.collectAsState()
    val lastRequestUuid by viewModel.lastRequestUuid.collectAsState()
    val logs by viewModel.logs.collectAsState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Status Card (Last Auth Result)
        val cardColor = when (lastAuthResult) {
            true -> Color.Green.copy(alpha = 0.1f)
            false -> Color.Red.copy(alpha = 0.1f)
            null -> MaterialTheme.colorScheme.surfaceVariant
        }
        val statusText = when (lastAuthResult) {
            true -> "SUCCESS"
            false -> "FAILURE"
            null -> "N/A"
        }
        val statusColor = when (lastAuthResult) {
            true -> Color(0xFF4CAF50)
            false -> Color.Red
            null -> Color.Gray
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = cardColor)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("Last auth result", fontSize = 14.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = statusText,
                    fontSize = 28.sp,
                    color = statusColor
                )
                lastRequestUuid?.let { uuid ->
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "UUID: $uuid",
                        fontSize = 12.sp,
                        color = Color.Gray,
                        fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "Verification Log Console",
                style = MaterialTheme.typography.titleMedium
            )
            Spacer(modifier = Modifier.width(16.dp))
            TextButton(
                onClick = { viewModel.clearLogs() }
            ) {
                Text("Clear")
            }
        }

        // Log Console
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (logs.isEmpty()) {
                    item {
                        Text("No events logged yet.", color = Color.Gray)
                    }
                } else {
                    items(logs) { log ->
                        Text(
                            text = log,
                            style = MaterialTheme.typography.bodyMedium,
                            fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace
                        )
                    }
                }
            }
        }
    }
}
