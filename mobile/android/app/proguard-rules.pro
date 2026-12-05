# CareTracker / MedTracker ProGuard & R8 Keep Rules

-keep class com.caretrackermobile.alarm.** { *; }
-keepclassmembers class com.caretrackermobile.alarm.** { *; }
-keep class com.caretrackermobile.MainActivity { *; }

# Keep @ReactMethod bridge methods
-keepclassmembers class * extends com.facebook.react.bridge.ReactContextBaseJavaModule {
    @com.facebook.react.bridge.ReactMethod <methods>;
}

# Notifee
-keep class io.invertase.notifee.** { *; }
-dontwarn io.invertase.notifee.**

# React Native Firebase Messaging & Core
-keep class io.invertase.firebase.** { *; }
-keep class com.google.firebase.** { *; }
-dontwarn io.invertase.firebase.**
