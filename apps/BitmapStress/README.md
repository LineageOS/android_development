# BitmapStress

BitmapStress is a performance and stress-testing application ported to AOSP designed to evaluate the system's handling of high-resolution bitmaps, particularly within notifications and media sessions.

The app features a swipeable tab interface, with each tab running a unique stress scenario simulating heavy system load using high-res images.

## Building and Installing

First, build the module from your AOSP checkout:

```bash
m BitmapStress
```

If you have an old version installed with a mismatched signature, uninstall it first:
```bash
adb uninstall com.google.android.performance.bitmapstress
```

Then, install the newly built APK onto your test device:
```bash
adb install -r -g $OUT/system/app/BitmapStress/BitmapStress.apk
```

## How to use the app

Once installed, launch the app from your launcher or via ADB:
```bash
adb shell am start -n com.google.android.performance.bitmapstress/.MainActivity
```

The app is split into 4 tabs (scenarios). Swipe left/right to navigate between them. Each tab has an **Execute** button that will trigger a burst of heavy notifications/media updates.

### Scenarios to try:

1. **Media**
   * **What it does:** Simulates a media player by starting an active `MediaSession`, requesting audio focus, and playing a dummy audio track. It then rapidly posts 10 media style notifications containing a massively upscaled (2048x2048) album art bitmap.
   * **What to observe:** Check if the system UI (Notification Shade, lock screen) stutters or drops frames when rendering the media controls and large album art.

2. **Messaging**
   * **What it does:** Uses `NotificationCompat.MessagingStyle` to simulate an influx of rapid chat messages. Each message uses a high-resolution avatar image (upscaled to 2048x2048).
   * **What to observe:** Look for System UI crashes (`OutOfMemoryError`), binder transaction too large exceptions, or UI lag when pulling down the notification shade while messages are flooding in.

3. **Big Picture**
   * **What it does:** Emits 10 high-priority notifications using `BigPictureStyle`, forcing the system to render a massive landscape image (upscaled to 4096x4096).
   * **Options:** You can toggle between loading the image as a raw `Bitmap` or via a `ContentUri`.
   * **What to observe:** Observe memory spikes and test how well the notification shade expands/collapses the big picture. Check if the URI-based approach performs better than the raw Bitmap approach.

4. **Person**
   * **What it does:** Simulates notifications utilizing the `android.app.Person` API. It creates a `Person` object with a high-res (2048x2048) avatar icon and fires 10 notifications sequentially.
   * **Options:** Similar to Big Picture, you can toggle between using a raw `Bitmap` or a `ContentUri`.
   * **What to observe:** Profile memory usage and binder transaction sizes when system services pass `Person` objects containing large bitmap parcels.

## Profiling & Debugging

* Capture a heap dump using the `adb shell am dumpheap -b <pid_or_package_name> /data/local/tmp/heapdump.hprof` command to analyze memory allocations. You can then pull the file and open it using **ahat** (see [go/ahat](http://go/ahat)).
* Capture a **Perfetto** trace to observe System UI jank and memory spikes during the execution of the scenarios.
