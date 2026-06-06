# AppJankTest

Android application designed for jank instrumentation and performance testing.

## Features

- **Scrolling**:
  - **ListView**: Standard `ListView` implementation with 1000 items.
  - **RecyclerView**: `RecyclerView` implementation with 1000 items.
  - **LazyColumn**: Jetpack Compose `LazyColumn` with 1000 items.
- **Web**:
  - **WebView**: Activity for testing WebView rendering and interaction performance.

## Build Instructions

### Soong (AOSP)

To build as part of an AOSP tree:

```bash
source build/envsetup.sh
lunch <target>
m AppJankTest
```

### Gradle

To build using Gradle:

```bash
./gradlew assembleDebug
```
