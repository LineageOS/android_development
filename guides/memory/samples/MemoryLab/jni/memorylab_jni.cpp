#include <jni.h>
#include <vector>
#include <cstdlib>
#include <cstring>
#include <sys/mman.h>
#include <unistd.h>
#include <fcntl.h>
#include <utility>
#include <sys/prctl.h>
#include <android/log.h>
#include <mutex>

#define LOG_TAG "MemoryLab"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

// Note: PR_SET_VMA_ANON_NAME is an Android-specific prctl
#ifndef PR_SET_VMA
#define PR_SET_VMA 0x53564d41
#endif
#ifndef PR_SET_VMA_ANON_NAME
#define PR_SET_VMA_ANON_NAME 0
#endif

namespace {
std::vector<void*> gNativeAllocations;
std::vector<std::pair<void*, size_t>> gMmapAllocations;
std::mutex gAllocMutex;
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeAllocate(JNIEnv* env, jobject thiz, jint megabytes) {
  (void)env;
  (void)thiz;
  std::lock_guard<std::mutex> lock(gAllocMutex);
  // Allocate in 10MB chunks to avoid monolithic allocation failures
  int num_chunks = megabytes / 10;
  if (num_chunks <= 0) num_chunks = 1;

  for (int c = 0; c < num_chunks; ++c) {
    size_t size = 10 * 1024 * 1024;
    void* ptr = malloc(size);
    if (ptr) {
      // Fill with random data so ZRAM cannot easily compress it
      uint8_t* byte_ptr = static_cast<uint8_t*>(ptr);
      for (size_t i = 0; i < size; i += 4096) {
        byte_ptr[i] = rand() % 256;
        for (size_t j = 0; j < 64; ++j) {
          byte_ptr[i + (rand() % 4096)] = rand() % 256;
        }
      }
      gNativeAllocations.push_back(ptr);
    }
  }
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeAllocateConstant(JNIEnv* env, jobject thiz, jint megabytes, jint value) {
  (void)env;
  (void)thiz;
  std::lock_guard<std::mutex> lock(gAllocMutex);
  int num_chunks = megabytes / 10;
  if (num_chunks <= 0) num_chunks = 1;

  for (int c = 0; c < num_chunks; ++c) {
    size_t size = 10 * 1024 * 1024;
    void* ptr = malloc(size);
    if (ptr) {
      // Fill with constant value
      memset(ptr, value, size);
      gNativeAllocations.push_back(ptr);
    }
  }
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeAllocateCompressible(JNIEnv* env, jobject thiz, jint megabytes) {
  // Use constant 0 for standard compressible allocation
  Java_com_android_memorylab_MainActivity_nativeAllocateConstant(env, thiz, megabytes, 0);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeFreeAll(JNIEnv* env, jobject thiz) {
  (void)env;
  (void)thiz;
  std::lock_guard<std::mutex> lock(gAllocMutex);
  for (void* ptr : gNativeAllocations) {
    free(ptr);
  }
  gNativeAllocations.clear();

  for (auto const& [ptr, size] : gMmapAllocations) {
    munmap(ptr, size);
  }
  gMmapAllocations.clear();
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeMmap(JNIEnv* env, jobject thiz, jint megabytes) {
  (void)env;
  (void)thiz;
  std::lock_guard<std::mutex> lock(gAllocMutex);
  size_t size = static_cast<size_t>(megabytes) * 1024 * 1024;
  // Anonymous private mapping
  void* ptr = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (ptr != MAP_FAILED) {
    // Name the mapping so it shows up as [anon:memorylab-clean] in showmap
    prctl(PR_SET_VMA, PR_SET_VMA_ANON_NAME, (unsigned long)ptr, size, (unsigned long)"memorylab-clean");
    gMmapAllocations.push_back({ptr, size});
  }
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeCreateFile(JNIEnv* env, jobject thiz, jstring path, jint megabytes) {
  (void)thiz;
  const char* nativePath = env->GetStringUTFChars(path, nullptr);
  size_t size_mb = static_cast<size_t>(megabytes);

  LOGI("Creating file %s of size %zu MB", nativePath, size_mb);
  int fd = open(nativePath, O_WRONLY | O_CREAT | O_TRUNC, 0666);
  if (fd != -1) {
    bool success = true;
    std::vector<uint8_t> buffer(1024 * 1024); // 1MB buffer
    for (size_t i = 0; i < size_mb; ++i) {
      // Randomize entire buffer for low compressibility
      uint32_t* word_ptr = reinterpret_cast<uint32_t*>(buffer.data());
      for (size_t j = 0; j < buffer.size() / sizeof(uint32_t); ++j) {
        word_ptr[j] = rand();
      }
      ssize_t written = write(fd, buffer.data(), buffer.size());
      if (written != static_cast<ssize_t>(buffer.size())) {
        LOGE("Failed to write full buffer: %s (written %zd/%zu)",
             strerror(errno), written, buffer.size());
        success = false;
        break;
      }
    }
    close(fd);
    if (success) {
      LOGI("File creation complete.");
    }
  } else {
    LOGE("Failed to create file: %s", strerror(errno));
  }
  env->ReleaseStringUTFChars(path, nativePath);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeMmapFile(JNIEnv* env, jobject thiz, jstring path, jint megabytes) {
  (void)thiz;
  const char* nativePath = env->GetStringUTFChars(path, nullptr);
  size_t size = static_cast<size_t>(megabytes) * 1024 * 1024;

  LOGI("Mmapping file %s of size %zu", nativePath, size);
  int fd = open(nativePath, O_RDONLY);
  if (fd != -1) {
    void* ptr = mmap(NULL, size, PROT_READ, MAP_PRIVATE, fd, 0);
    if (ptr != MAP_FAILED) {
      LOGI("Mmap success at %p, populating...", ptr);
      // Read every page to populate page cache
      volatile uint8_t* byte_ptr = static_cast<uint8_t*>(ptr);
      uint8_t sum = 0;
      for (size_t i = 0; i < size; i += 4096) {
        sum += byte_ptr[i];
      }
      {
        std::lock_guard<std::mutex> lock(gAllocMutex);
        gMmapAllocations.push_back({ptr, size});
      }
      LOGI("Populate done, sum=%d", (int)sum);
    } else {
      LOGE("Mmap failed: %s", strerror(errno));
    }
    close(fd);
  } else {
    LOGE("Open failed for %s: %s", nativePath, strerror(errno));
  }
  env->ReleaseStringUTFChars(path, nativePath);
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeThrashMmap(JNIEnv* env, jobject thiz, jint iterations) {
  (void)env;
  (void)thiz;
  std::vector<std::pair<void*, size_t>> allocations_copy;
  {
    std::lock_guard<std::mutex> lock(gAllocMutex);
    allocations_copy = gMmapAllocations;
  }
  for (int it = 0; it < iterations; ++it) {
    for (auto const& [ptr, size] : allocations_copy) {
      volatile uint8_t* byte_ptr = static_cast<uint8_t*>(ptr);
      uint8_t sum = 0;
      for (size_t i = 0; i < size; i += 4096) {
        sum += byte_ptr[i];
      }
      (void)sum;
    }
  }
}

extern "C" JNIEXPORT void JNICALL
Java_com_android_memorylab_MainActivity_nativeConsumeStack(JNIEnv* env, jobject thiz, jint kilobytes) {
  (void)env;
  (void)thiz;

  // Using a fixed size local buffer to ensure stack allocation.
  // 64KB is safe for Android's 1MB default stack.
  if (kilobytes > 64) kilobytes = 64;

  char buffer[64 * 1024];
  memset(buffer, 1, kilobytes * 1024);
}
