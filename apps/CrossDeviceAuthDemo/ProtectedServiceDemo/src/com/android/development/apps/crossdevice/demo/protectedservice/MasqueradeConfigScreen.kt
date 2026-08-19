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

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Screen for configuring masquerade settings.
 *
 * This allows the user to simulate various scenarios when sending a cross-device auth
 * request without having to use a real device for each possible form factor.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MasqueradeConfigScreen(
    viewModel: MasqueradeViewModel
) {
    val config by viewModel.masqueradeConfig.collectAsState()
    var dropdownExpanded by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Enable Masquerade",
                fontSize = 18.sp,
                style = MaterialTheme.typography.titleMedium
            )
            Switch(
                checked = config.isEnabled,
                onCheckedChange = { viewModel.setMasqueradeEnabled(it) }
            )
        }

        if (config.isEnabled) {
            Text(
                text = "Device Configuration",
                fontSize = 18.sp,
                style = MaterialTheme.typography.titleMedium
            )

            ExposedDropdownMenuBox(
                expanded = dropdownExpanded,
                onExpandedChange = { dropdownExpanded = it }
            ) {
                OutlinedTextField(
                    value = config.deviceType.displayName,
                    onValueChange = {},
                    readOnly = true,
                    trailingIcon = {
                        ExposedDropdownMenuDefaults.TrailingIcon(
                            expanded = dropdownExpanded
                        )
                    },
                    modifier = Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    label = { Text("Device Type") }
                )
                ExposedDropdownMenu(
                    expanded = dropdownExpanded,
                    onDismissRequest = { dropdownExpanded = false }
                ) {
                    DeviceType.values().forEach { type ->
                        DropdownMenuItem(
                            text = { Text(type.displayName) },
                            onClick = {
                                viewModel.updateConfig(
                                    config.copy(deviceType = type)
                                )
                                dropdownExpanded = false
                            }
                        )
                    }
                }
            }

            Divider()

            OutlinedTextField(
                value = config.packageName,
                onValueChange = {
                    viewModel.updateConfig(config.copy(packageName = it))
                },
                label = { Text("Package Name Override") },
                placeholder = { Text("Default: demo app package") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Package in Foreground")
                Switch(
                    checked = config.isPackageInForeground,
                    onCheckedChange = {
                        viewModel.updateConfig(config.copy(isPackageInForeground = it))
                    }
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Device Secure (Lockscreen Set)")
                Switch(
                    checked = config.isDeviceSecure,
                    onCheckedChange = {
                        viewModel.updateConfig(config.copy(isDeviceSecure = it))
                    }
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Device Locked")
                Switch(
                    checked = config.isDeviceLocked,
                    onCheckedChange = {
                        viewModel.updateConfig(config.copy(isDeviceLocked = it))
                    }
                )
            }
        }
    }
}
