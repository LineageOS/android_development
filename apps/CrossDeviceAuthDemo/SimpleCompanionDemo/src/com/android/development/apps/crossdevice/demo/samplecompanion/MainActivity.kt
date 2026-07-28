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

package com.android.development.apps.crossdevice.demo.samplecompanion

import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dagger.hilt.android.AndroidEntryPoint

/** Main activity for SimpleCompanionDemo.
 *
 * Provides a minimal UI to manage companion pairing and associations.
 *
 * Note: You must manually bond the two devices via Bluetooth Settings before using this app and
 * creating the first association.
 */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {
    private val TAG = "SimpleCompanionMainActivity"

    private val viewModel: CompanionViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    CompanionScreen(viewModel)
                }
            }
        }
    }

    private fun enableDiscoverability() {
        try {
            val intent = Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).apply {
                putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300)
            }
            startActivity(intent)
            Log.i(TAG, "Launched Bluetooth discoverable request dialog")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to launch discoverable dialog", e)
        }
    }

    @Composable
    fun CompanionScreen(viewModel: CompanionViewModel) {
        val uiState by viewModel.uiState.collectAsState()

        val associationLauncher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.StartIntentSenderForResult(),
            onResult = { result ->
                viewModel.onAssociationResult(result.resultCode == Activity.RESULT_OK)
            }
        )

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
                text = "Simple Companion Demo",
                style = MaterialTheme.typography.headlineMedium
            )

            if (uiState.associations.isEmpty()) {
                Button(
                    onClick = {
                        enableDiscoverability()
                        viewModel.startAssociation(mainExecutor) { intentSender ->
                            associationLauncher.launch(
                                IntentSenderRequest.Builder(intentSender)
                                    .build()
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Associate with Remote Device")
                }
            } else {
                Button(
                    onClick = {
                        viewModel.disassociateAll()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Remove Existing Association(s)")
                }
            }

            Text(text = "Status: ${uiState.status}")

            Spacer(modifier = Modifier.height(24.dp))

            Text(
                text = "Current Associations:",
                style = MaterialTheme.typography.titleMedium
            )

            if (uiState.associations.isEmpty()) {
                Text("No associations found")
            } else {
                uiState.associations.forEach { assoc ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("Device: ${assoc.displayName ?: "Unknown"}")
                            Text("ID: ${assoc.id}")
                            Text("MAC: ${assoc.deviceMacAddress ?: "N/A"}")
                            Spacer(modifier = Modifier.height(8.dp))
                            Button(
                                onClick = { viewModel.disassociate(assoc.id) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Remove Association (${assoc.id})")
                            }
                        }
                    }
                }
            }
        }
    }
}
