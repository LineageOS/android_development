# AppCompatTest

A manual testing application for L&T AppCompat features.
Used by framework developers and testers to manually verify WindowManager and App Compat behaviors.

## Building & Running

To build, install, and launch the application in a single command, run:

```bash
m AppCompatTest && adb install -r $OUT/system/app/AppCompatTest/AppCompatTest.apk && adb shell am start -n com.android.appcompat.test/.MainActivity
```

To build, install, and launch the SDK 34 side-by-side version (to test legacy coupled configuration and pre-Kilo behavior):

```bash
m AppCompatTest34 && adb install -r $OUT/system/app/AppCompatTest34/AppCompatTest34.apk && adb shell am start -n com.android.appcompat.test34/com.android.appcompat.test.MainActivity
```

## Code Review & AI Generation

Most of the code in this application is AI-generated and is intended strictly for manual testing and debugging purposes. As such, code reviews for this project do not need to be rigorously thorough regarding architecture or styling, as long as the manual test scenarios function correctly.
