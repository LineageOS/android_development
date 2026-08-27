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

package com.android.development.apps.crossdevice.demo.agenttarget

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import dagger.hilt.android.AndroidEntryPoint
import java.util.Hashtable

/** Main activity for ReceivingAgentAppDemo handling QR scanning, Bluetooth listening, and verification. */
@AndroidEntryPoint(value = ComponentActivity::class)
class MainActivity : Hilt_MainActivity() {

    private val viewModel: ReceivingAgentViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    ReceivingAgentScreen(viewModel)
                }
            }
        }
    }

    override fun onStop() {
        super.onStop()

        viewModel.resetState()
    }

    @Composable
    fun ReceivingAgentScreen(viewModel: ReceivingAgentViewModel) {
        val uiState by viewModel.uiState.collectAsState()
        var manualUuid by remember { mutableStateOf("") }
        var isScanning by remember { mutableStateOf(false) }

        val cameraPermissionLauncher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.RequestPermission(),
            onResult = { isGranted ->
                if (isGranted) {
                    isScanning = true
                }
            }
        )

        if (isScanning) {
            Box(modifier = Modifier.fillMaxSize()) {
                QrScannerView(
                    onQrCodeScanned = { uuid ->
                        viewModel.onTokenChanged(uuid)
                        isScanning = false
                    },
                    onClose = { isScanning = false }
                )
            }
        } else {
            val scrollState = rememberScrollState()
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .systemBarsPadding()
                    .verticalScroll(scrollState)
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(
                    text = "Receiving Agent App",
                    style = MaterialTheme.typography.headlineMedium,
                    modifier = Modifier.padding(bottom = 24.dp)
                )

                // Token Input Section
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("Acquire Token", fontSize = 12.sp, color = Color.Gray)
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            OutlinedTextField(
                                value = manualUuid,
                                onValueChange = {
                                    manualUuid = it
                                    if (it.isNotEmpty()) {
                                        viewModel.onTokenChanged(it)
                                    }
                                },
                                label = { Text("Manual UUID") },
                                modifier = Modifier.weight(1f),
                                singleLine = true
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Button(onClick = {
                                cameraPermissionLauncher.launch(android.Manifest.permission.CAMERA)
                            }) {
                                Text("Scan")
                            }
                        }
                    }
                }

                // Active Token Display
                uiState.token?.let {
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("Active Token (UUID):", fontSize = 12.sp, color = Color.Gray)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(text = it, fontSize = 16.sp, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }

                // Action Button
                Button(
                    onClick = {
                        viewModel.verifyActiveToken()
                    },
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    enabled = !uiState.token.isNullOrBlank()
                ) {
                    Text("Request Access to Protected Service", fontSize = 16.sp)
                }

                // Result Display
                uiState.verificationResult?.let { result ->
                    Card(
                        modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
                        colors = CardDefaults.cardColors(
                            containerColor =
                                if (result == "Access Granted!") {
                                    Color.Green.copy(alpha = 0.1f)
                                } else {
                                    Color.Red.copy(alpha = 0.1f)
                                }
                        )
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = result,
                                fontSize = 18.sp,
                                color = if (result == "Access Granted!") Color(0xFF4CAF50) else Color.Red
                            )
                            uiState.verificationError?.let { err ->
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(text = err, fontSize = 14.sp, color = Color.Red)
                            }
                        }
                    }
                }

                // Authenticated Message Display (shown only on success)
                uiState.authenticatedMessage?.let { authMsg ->
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 16.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant
                        )
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp)
                        ) {
                            Text(
                                text = "Authenticated Message:",
                                fontSize = 14.sp,
                                color = MaterialTheme.colorScheme.primary,
                                style = MaterialTheme.typography.labelLarge
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            val cardHorizontalScroll = rememberScrollState()
                            Text(
                                text = authMsg,
                                fontSize = 13.sp,
                                fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.fillMaxWidth().horizontalScroll(cardHorizontalScroll)
                            )
                        }
                    }
                }
            }
        }
    }

    @Composable
    fun QrScannerView(
        onQrCodeScanned: (String) -> Unit,
        onClose: () -> Unit
    ) {
        val context = LocalContext.current
        val lifecycleOwner = LocalLifecycleOwner.current
        val cameraProviderFuture = remember { ProcessCameraProvider.getInstance(context) }

        Box(modifier = Modifier.fillMaxSize()) {
            AndroidView(
                factory = { ctx ->
                    PreviewView(ctx).apply {
                        scaleType = PreviewView.ScaleType.FILL_CENTER
                    }
                },
                modifier = Modifier.fillMaxSize(),
                update = { previewView ->
                    val executor = ContextCompat.getMainExecutor(context)
                    cameraProviderFuture.addListener({
                        val cameraProvider = cameraProviderFuture.get()
                        val preview = androidx.camera.core.Preview.Builder().build().apply {
                            setSurfaceProvider(previewView.surfaceProvider)
                        }

                        val imageAnalysis = ImageAnalysis.Builder()
                            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                            .build()

                        val reader = MultiFormatReader().apply {
                            val hints = Hashtable<DecodeHintType, Any>()
                            hints[DecodeHintType.POSSIBLE_FORMATS] = listOf(BarcodeFormat.QR_CODE)
                            setHints(hints)
                        }

                        imageAnalysis.setAnalyzer(executor) { imageProxy ->
                            val bytes = imageProxy.toLuminanceBytes()
                            val source = PlanarYUVLuminanceSource(
                                bytes,
                                imageProxy.width,
                                imageProxy.height,
                                0, 0,
                                imageProxy.width,
                                imageProxy.height,
                                false
                            )
                            val binaryBitmap = BinaryBitmap(HybridBinarizer(source))
                            try {
                                val result = reader.decodeWithState(binaryBitmap)
                                val text = result.text
                                if (text != null) {
                                    onQrCodeScanned(text)
                                }
                            } catch (e: Exception) {
                                // No QR code found in this frame
                            } finally {
                                imageProxy.close()
                            }
                        }

                        val cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA

                        try {
                            cameraProvider.unbindAll()
                            cameraProvider.bindToLifecycle(
                                lifecycleOwner,
                                cameraSelector,
                                preview,
                                imageAnalysis
                            )
                        } catch (e: Exception) {
                            Log.e("QrScannerView", "Use case binding failed", e)
                        }
                    }, executor)
                }
            )

            Button(
                onClick = onClose,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(16.dp)
            ) {
                Text("Close")
            }
        }
    }

    private fun ImageProxy.toLuminanceBytes(): ByteArray {
        val yBuffer = planes[0].buffer
        val ySize = yBuffer.remaining()
        val bytes = ByteArray(ySize)
        yBuffer.get(bytes)
        return bytes
    }
}
