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

package com.android.development.apps.crossdeviceauth.debug

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModelProvider
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.result.IntentSenderRequest

/**
 * Main screen of the Cross-Device Auth demonstration app.
 */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {
    @Inject lateinit var repository: CrossDeviceAuthRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        repository.start()

        val originatorViewModel = ViewModelProvider(this).get(OriginatorViewModel::class.java)
        val recipientViewModel = ViewModelProvider(this).get(RecipientViewModel::class.java)

        setContent {
            MaterialTheme {
                DemoAppScreen(originatorViewModel, recipientViewModel)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()

        repository.stop()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DemoAppScreen(originatorViewModel: OriginatorViewModel, recipientViewModel: RecipientViewModel) {
    var selectedTab by remember { mutableStateOf(0) }
    val tabs = listOf("Originator", "Recipient")

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Cross-Device Auth Demo", fontSize = 20.sp) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.primaryContainer)
            )
        }
    ) { padding ->
        Column(modifier = Modifier.padding(padding).fillMaxSize()) {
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
                0 -> OriginatorTab(originatorViewModel)
                1 -> RecipientTab(recipientViewModel)
            }
        }
    }
}

@Composable
fun OriginatorTab(viewModel: OriginatorViewModel) {
    val uiState by viewModel.uiState.collectAsState()

    val associationLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartIntentSenderForResult(),
        onResult = { _ -> }
    )

    LaunchedEffect(uiState.associationIntentSender) {
        uiState.associationIntentSender?.let { intentSender ->
            associationLauncher.launch(
                IntentSenderRequest.Builder(intentSender).build()
            )
            viewModel.consumeAssociationIntentSender()
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Connection Status", fontSize = 14.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    when (val status = uiState.connectionStatus) {
                        is ConnectionStatus.Disconnected -> "Device Not Associated"
                        is ConnectionStatus.PairingRequired -> "Associated, but Pairing Required"
                        is ConnectionStatus.Connected -> "Connected to: ${status.deviceName}"
                    },
                    fontSize = 18.sp,
                    color = when (uiState.connectionStatus) {
                        is ConnectionStatus.Disconnected -> Color.Red
                        is ConnectionStatus.PairingRequired -> Color(0xFFFF9800)
                        is ConnectionStatus.Connected -> Color(0xFF4CAF50)
                    }
                )
            }
        }

        if (uiState.isPairingRequired) {
            Button(
                onClick = { viewModel.initiatePairing() },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.tertiary)
            ) {
                Text("Initiate Bluetooth Pairing")
            }
        }

        Button(
            onClick = { viewModel.associateDevice() },
            modifier = Modifier.fillMaxWidth(),
            enabled = uiState.isAssociateEnabled
        ) {
            Text("Associate with Verifier Device")
        }

        if (uiState.isDisassociateEnabled) {
            Button(
                onClick = { viewModel.removeAssociation() },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = Color.Red)
            ) {
                Text("Remove Companion Association")
            }
        }

        Divider(modifier = Modifier.padding(vertical = 8.dp))

        Button(
            onClick = { viewModel.sendAuthRequest() },
            modifier = Modifier.fillMaxWidth().height(56.dp),
            enabled = uiState.isSendRequestEnabled,
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary)
        ) {
            Text("Send Cross-Device Auth Request", fontSize = 16.sp)
        }

        Card(modifier = Modifier.fillMaxWidth().padding(top = 16.dp)) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Generated Request Token (UUID):", fontSize = 12.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(4.dp))
                Text(uiState.generatedToken, fontSize = 16.sp, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RecipientTab(viewModel: RecipientViewModel) {
    val uiState by viewModel.uiState.collectAsState()

    val associationLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartIntentSenderForResult(),
        onResult = { _ -> }
    )

    LaunchedEffect(key1 = viewModel) {
        viewModel.associationPendingFlow.collect { intentSender ->
            associationLauncher.launch(
                IntentSenderRequest.Builder(intentSender).build()
            )
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Connection Status", fontSize = 14.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    when (val status = uiState.connectionStatus) {
                        is ConnectionStatus.Disconnected -> "Device Not Associated"
                        is ConnectionStatus.PairingRequired -> "Associated, but Pairing Required"
                        is ConnectionStatus.Connected -> "Connected to: ${status.deviceName}"
                    },
                    fontSize = 18.sp,
                    color = when (uiState.connectionStatus) {
                        is ConnectionStatus.Disconnected -> Color.Red
                        is ConnectionStatus.PairingRequired -> Color(0xFFFF9800)
                        is ConnectionStatus.Connected -> Color(0xFF4CAF50)
                    }
                )
            }
        }

        if (uiState.isPairingRequired) {
            Button(
                onClick = { viewModel.initiatePairing() },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.tertiary)
            ) {
                Text("Initiate Bluetooth Pairing")
            }
        }

        if (uiState.isDisassociateEnabled) {
            Button(
                onClick = { viewModel.removeAssociation() },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = Color.Red)
            ) {
                Text("Remove Companion Association")
            }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Verify Authentication Request", fontSize = 14.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = uiState.inputUuid,
                    onValueChange = { viewModel.updateInputUuid(it) },
                    label = { Text("Enter Request UUID") },
                    placeholder = { Text("e.g. f81d4fae-7dec-11d0-a765-00a0c91e6bf6") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    enabled = uiState.connectionStatus is ConnectionStatus.Connected
                )
            }
        }

        Button(
            onClick = { viewModel.verifyAuthRequest() },
            modifier = Modifier.fillMaxWidth().height(56.dp),
            enabled = uiState.isVerifyEnabled
        ) {
            Text("Verify Request", fontSize = 16.sp)
        }

        if (uiState.verificationOutcome.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
                colors = CardDefaults.cardColors(containerColor = uiState.outcomeColor.copy(alpha = 0.1f))
            ) {
                Column(modifier = Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(uiState.verificationOutcome, fontSize = 16.sp, color = uiState.outcomeColor)
                }
            }
        }
    }
}
