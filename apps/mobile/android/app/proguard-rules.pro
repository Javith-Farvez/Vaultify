# Vaultify Android Release ProGuard / R8 Configuration

# Preserve annotations, generic signatures, and line numbers for RN/Expo reflection & stack traces
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable

# Vaultify native application entry points and custom off-thread PBKDF2 / SAF ContentResolver module
-keep class com.vaultify.mobile.MainApplication { *; }
-keep class com.vaultify.mobile.MainActivity { *; }
-keep class com.vaultify.mobile.VaultifyCryptoPackage { *; }
-keep class com.vaultify.mobile.VaultifyCryptoModule { *; }

# React Native bridge, TurboModules, Fabric, Hermes, and JNI
-keep class * implements com.facebook.react.ReactPackage { *; }
-keep class * implements com.facebook.react.bridge.NativeModule { *; }
-keep class * implements com.facebook.react.bridge.JavaScriptModule { *; }
-keepclassmembers class * {
    @com.facebook.react.bridge.ReactMethod <methods>;
}
-keepclassmembers,includedescriptorclasses class * {
    native <methods>;
}
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.react.fabric.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }

# Expo Modules Core, autolinking, and Vaultify-critical security/storage/SAF native modules
-keep class expo.modules.ExpoModulesPackageList { *; }
-keep class * extends expo.modules.kotlin.modules.Module { *; }
-keep class * implements expo.modules.core.interfaces.Package { *; }
-keep class * extends expo.modules.core.BasePackage { *; }
-keep class expo.modules.securestore.** { *; }
-keep class expo.modules.localauthentication.** { *; }
-keep class expo.modules.documentpicker.** { *; }
-keep class expo.modules.filesystem.** { *; }
-keep class expo.modules.crypto.** { *; }
-keep class expo.modules.screencapture.** { *; }
-keep class expo.modules.notifications.** { *; }
-keep class expo.modules.sharing.** { *; }
-keep class expo.modules.clipboard.** { *; }

# AndroidX BiometricPrompt prompt callbacks & Keystore crypto helpers
-keep class androidx.biometric.** { *; }
