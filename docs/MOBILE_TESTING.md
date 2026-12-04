# Vaultify Mobile Testing Strategy & Verification

## 1. Automated Unit & Integration Suites (`apps/mobile/tests/`)
Run via `npm run typecheck --prefix apps/mobile` and `npm test --prefix apps/mobile`:
- `tests/cryptoInterop.test.ts`:
  - Domain separation between MEK and authentication proof + HMAC challenge response.
  - Cross-runtime interoperability proving Mobile (`@noble/hashes` + `@noble/ciphers`) and Web Crypto API (`crypto.subtle`) derive identical 256-bit keys and decrypt each other's AES-256-GCM ciphertexts with AAD binding.
  - Wrong-key & ciphertext tampering rejection.
  - CSPRNG password/passphrase generator coverage.
  - Encrypted backup export, SHA-256 integrity validation, wrong passphrase rejection, and tamper rejection.
- `tests/biometricsStorage.test.ts`:
  - Enrollment & AES-256-GCM MEK key-wrapping under mocked `SecureStoreAdapter` (`requireAuthentication: true`) and `LocalAuthAdapter`.
  - Verification that raw MEK and Master Password never appear in persistent storage entries.
  - User cancellation, wrong `userId` AAD rejection, and key wiping on `clearSession()`.
- `tests/vaultSync.test.ts`:
  - End-to-end Zustand store verification against simulated backend HTTP responses: registration, zero-knowledge payload verification, 2FA token & recovery code login, CRUD validation, `lockVault` zeroing `activeMek`, biometric unlock, Change Master Password, OCC `409 Conflict` resolution, offline pending retry, `401` session expiration handling, password health scoring, k-Anonymity HIBP prefix audit, and opt-in notification consent.

## 2. Backend Integration Coverage
- `backend/src/tests/phase14ChangePassword.test.ts`: Verifies real PostgreSQL + Prisma transaction for `POST /api/auth/change-password`, challenge-response auth proof verification, OCC `409 Conflict`, vault version bump, and revocation of other active sessions.

## 3. Build & Packaging Verification
- **Metro + Hermes Bytecode Export**: `npx expo export --platform android --output-dir dist-android --clear` and `npx expo export --platform ios --output-dir dist-ios --clear` compile all 3,046 Metro modules into Hermes bytecode (`.hbc`) cleanly.
- **Native Prebuild & Android Gradle APK**: Validated with `npx expo prebuild --platform android --no-install` and `./gradlew.bat assembleDebug --init-script ../scripts/gradle-repo1-init.gradle --no-daemon --max-workers=1 -Dorg.gradle.internal.http.socketTimeout=120000 -Dorg.gradle.internal.http.connectionTimeout=120000`, producing `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` (verified with `aapt2 dump badging`).
- **Platform Runtime Limits**:
  - Physical Android / Emulator execution (hardware Keystore `SecureStore`, `BiometricPrompt`, `FLAG_SECURE`, live UI journeys) is `NOT TESTED` when no ADB device or AVD emulator is present.
  - iOS Xcode compilation (`xcodebuild`), Simulator, Face ID / Touch ID, and iOS Keychain runtime are `BLOCKED` on Windows hosts lacking macOS/Xcode.

