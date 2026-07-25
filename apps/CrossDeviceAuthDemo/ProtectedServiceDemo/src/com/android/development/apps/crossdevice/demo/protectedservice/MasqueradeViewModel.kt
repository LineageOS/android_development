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

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/** ViewModel managing masquerade configuration state for ProtectedServiceDemo. */
@HiltViewModel
class MasqueradeViewModel @Inject constructor(
    private val masqueradeRepository: MasqueradeRepository
) : ViewModel() {

    val masqueradeConfig: StateFlow<MasqueradeConfig> = masqueradeRepository.masqueradeConfigFlow

    fun setMasqueradeEnabled(enabled: Boolean) {
        viewModelScope.launch {
            val current = masqueradeRepository.getMasqueradeConfig()
            masqueradeRepository.saveMasqueradeConfig(current.copy(isEnabled = enabled))
        }
    }

    fun updateConfig(config: MasqueradeConfig) {
        viewModelScope.launch {
            masqueradeRepository.saveMasqueradeConfig(config)
        }
    }
}
