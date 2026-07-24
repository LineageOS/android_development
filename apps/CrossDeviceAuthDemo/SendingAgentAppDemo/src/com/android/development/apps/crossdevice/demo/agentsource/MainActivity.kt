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

package com.android.development.apps.crossdevice.demo.agentsource

import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import dagger.hilt.android.AndroidEntryPoint

private const val TAG = "SendingAgentMainActivity"

/** Main activity for SendingAgentAppDemo providing QR generation UI. */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {

    private val viewModel: SendingAgentViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val targetMacFromIntent = intent.getStringExtra("target_mac")
        Log.i(TAG, "onCreate: target_mac from intent = $targetMacFromIntent")

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    SendingAgentScreen(viewModel)
                }
            }
        }
    }

    @Composable
    fun SendingAgentScreen(viewModel: SendingAgentViewModel) {
        val uiState by viewModel.uiState.collectAsState()
        val context = LocalContext.current
        val mainExecutor = context.mainExecutor

        LaunchedEffect(Unit) {
            viewModel.refreshAssociations()
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .systemBarsPadding()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "Sending Agent App",
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.padding(bottom = 16.dp)
            )

            if (uiState.error != null) {
                Text(text = "Error: ${uiState.error}", color = MaterialTheme.colorScheme.error)
            }

            if (uiState.associations.isEmpty()) {
                Text(text = "No associated devices found. Please associate in Companion App.")
            } else {
                var selectedIndex by remember { mutableStateOf(0) }
                if (selectedIndex >= uiState.associations.size) {
                    selectedIndex = 0
                }
                val selectedAssoc = uiState.associations[selectedIndex]

                Text(text = "Target Device: ${selectedAssoc.displayName ?: "Unknown"}")
                Text(text = "MAC: ${selectedAssoc.deviceMacAddress}")

                if (uiState.associations.size > 1) {
                    Text(text = "Select Device:", style = MaterialTheme.typography.titleSmall)
                    uiState.associations.forEachIndexed { index, assoc ->
                        if (index != selectedIndex) {
                            Button(onClick = { selectedIndex = index }) {
                                Text(text = assoc.displayName?.toString() ?: assoc.deviceMacAddress?.toString() ?: "Device $index")
                            }
                        }
                    }
                }

                val obfuscatedDeviceId = selectedAssoc.obfuscatedId ?: selectedAssoc.id.toString()
                val deviceId = selectedAssoc.deviceId

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally)
                ) {
                    Button(
                        onClick = {
                            viewModel.generateAuthToken(obfuscatedDeviceId, deviceId, mainExecutor)
                        }
                    ) {
                        Text("Generate Auth QR Code")
                    }

                    TextButton(
                        onClick = {
                            val intent = Intent().apply {
                                component = ComponentName(
                                    "com.android.development.apps.crossdevice.demo.protectedservice",
                                    "com.android.development.apps.crossdevice.demo.protectedservice.MainActivity"
                                )
                                putExtra("START_TAB", 1)
                            }
                            try {
                                context.startActivity(intent)
                            } catch (e: Exception) {
                                Log.e(TAG, "Failed to start ProtectedServiceDemo", e)
                            }
                        }
                    ) {
                        Text("Configure Masquerade")
                    }
                }

                Text(
                    text = "Status: ${uiState.status}",
                    style = MaterialTheme.typography.bodyLarge
                )

                uiState.token?.let {
                    Text(text = "Token (UUID):", style = MaterialTheme.typography.titleSmall)
                    Text(text = it, style = MaterialTheme.typography.bodyMedium)
                }

                uiState.qrBitmap?.let {
                    Image(
                        bitmap = it,
                        contentDescription = "Auth Token QR Code",
                        modifier = Modifier.size(256.dp)
                    )
                }
            }
        }
    }
}
