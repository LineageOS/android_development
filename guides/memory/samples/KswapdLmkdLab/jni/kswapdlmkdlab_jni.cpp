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

#include <jni.h>
#include <stdlib.h>
#include <android/log.h>

#define TAG "KswapdLmkdLab.JNI"
#define LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, TAG, __VA_ARGS__)

// Common allocation logic to avoid duplication.
// This allocates incompressible memory and dirty it to ensure it becomes resident.
// It also reads a value to prevent compiler optimization.
void do_allocation(jlong size) {
    void* ptr = malloc(size);
    if (ptr) {
        LOGD("Allocated %lld bytes", (long long)size);

        int* iptr = (int*)ptr;
        jlong count = size / sizeof(int);
        for (jlong i = 0; i < count; i++) {
            iptr[i] = rand();
        }
        LOGD("Filled with random data");
        // Read a value to prevent compiler optimization from removing the writes
        LOGD("Sample value: %d", iptr[count / 2]);
    } else {
        LOGD("Failed to allocate %lld bytes", (long long)size);
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_kswapdlmkdlab_MainActivity_allocateNativeMemory(JNIEnv* /* env */, jobject /* this */, jlong size) {
    do_allocation(size);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_kswapdlmkdlab_LabService_allocateNativeMemory(JNIEnv* /* env */, jobject /* this */, jlong size) {
    do_allocation(size);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_kswapdlmkdlab_LabForegroundService_allocateNativeMemory(JNIEnv* /* env */, jobject /* this */, jlong size) {
    do_allocation(size);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_kswapdlmkdlab_CachedReceiver_allocateNativeMemory(JNIEnv* /* env */, jobject /* this */, jlong size) {
    do_allocation(size);
}
