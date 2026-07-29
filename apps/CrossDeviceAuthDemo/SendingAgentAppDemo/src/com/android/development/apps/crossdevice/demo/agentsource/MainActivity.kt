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
import android.content.Context
import androidx.compose.foundation.clickable
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import dagger.hilt.android.AndroidEntryPoint

import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.withStyle

/**
 * Main activity for SendingAgentAppDemo.
 *
 * This demo agent uses a QR code to send the generated token to the target device. In a real
 * implementation, this can be done over whatever channel the developer chooses.
 */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {
    private val TAG = "SendingAgentMainActivity"

    private val viewModel: SendingAgentViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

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

    override fun onResume() {
        super.onResume()

        viewModel.checkMasqueradeState()
        viewModel.refreshAssociations()
    }

    override fun onStop() {
        super.onStop()

        viewModel.resetToken()
    }

    private fun openMasqueradeConfig(context: Context) {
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

    @Composable
    fun SendingAgentScreen(viewModel: SendingAgentViewModel) {
        val uiState by viewModel.uiState.collectAsState()
        val context = LocalContext.current
        val mainExecutor = context.mainExecutor

        LaunchedEffect(Unit) {
            viewModel.refreshAssociations()
            viewModel.checkMasqueradeState()
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .systemBarsPadding()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Sending Agent App",
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.padding(bottom = 8.dp)
            )

            Card(
                colors = CardDefaults.cardColors(
                    containerColor = if (uiState.isMasqueradeEnabled) {
                        MaterialTheme.colorScheme.primaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant
                    }
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { openMasqueradeConfig(context) }
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = buildAnnotatedString {
                                withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                                    append("Masquerade Mode: ")
                                }
                                append(if (uiState.isMasqueradeEnabled) "ON" else "OFF")
                            },
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = "Tap to configure masquerade settings",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    Switch(
                        checked = uiState.isMasqueradeEnabled,
                        onCheckedChange = { openMasqueradeConfig(context) }
                    )
                }
            }

            if (uiState.error != null) {
                Text(text = "Error: ${uiState.error}", color = MaterialTheme.colorScheme.error)
            }

            if (uiState.associations.isEmpty()) {
                Text(text = "No associated devices found. Please associate in the Companion App.")
            } else {
                var selectedIndex by remember { mutableStateOf(0) }
                if (selectedIndex >= uiState.associations.size) {
                    selectedIndex = 0
                }
                val selectedAssoc = uiState.associations[selectedIndex]

                Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                            append("Target Device: ")
                        }
                        append(selectedAssoc.displayName?.toString() ?: "Unknown")
                    },
                    style = MaterialTheme.typography.bodyLarge
                )
                Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                            append("MAC: ")
                        }
                        append(selectedAssoc.deviceMacAddress?.toString() ?: "Unknown")
                    },
                    style = MaterialTheme.typography.bodyLarge
                )

                if (uiState.associations.size > 1) {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                                append("Select Device: ")
                            }
                        },
                        style = MaterialTheme.typography.bodyLarge
                    )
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

                Button(
                    onClick = {
                        viewModel.generateAuthToken(obfuscatedDeviceId, deviceId, mainExecutor)
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Generate Auth QR Code")
                }

                Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                            append("Status: ")
                        }
                        append(uiState.status)
                    },
                    style = MaterialTheme.typography.bodyLarge
                )

                if (uiState.ttlRemainingSeconds > 0) {
                    val mins = uiState.ttlRemainingSeconds / 60
                    val secs = uiState.ttlRemainingSeconds % 60
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                                append("Token TTL: ")
                            }
                            append(String.format("%dm %02ds", mins, secs))
                        },
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.primary
                    )
                }

                uiState.token?.let {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                                append("Token (UUID): ")
                            }
                        },
                        style = MaterialTheme.typography.bodyLarge
                    )
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                uiState.qrBitmap?.let {
                    Image(
                        bitmap = it,
                        contentDescription = "Auth Token QR Code",
                        modifier = Modifier.size(220.dp)
                    )
                }
            }
        }
    }
}
