# Vaultify Mobile Application

Expo + React Native + TypeScript zero-knowledge mobile client for the Vaultify Password Manager (`apps/mobile/`).

## Key Features
- **Zero-Knowledge Architecture**: PBKDF2-HMAC-SHA256 (`600,000` iterations via `@noble/hashes`) and AES-256-GCM (`@noble/ciphers`) execute completely on-device using `expo-crypto` CSPRNG.
- **Protocol Interoperability**: Bit-for-bit compatible with Vaultify Web (`frontend/`) and Browser Extension (`apps/browser-extension/`) envelopes (`version`, `encryption.{algorithm, iv, ciphertext, tag, aad}`).
- **20 Screens via Expo Router**: Splash, Welcome, Login, Register, Unlock, Two-Factor Auth, Dashboard, Password Vault, Item Detail, Add/Edit Entry, Secure Notes, Identity Vault, Cards Vault, Generator, Security Center, Active Sessions, Settings, Biometric Settings, Encrypted Backup & Restore, and Account Info / Change Master Password.
- **Hardware-Gated Biometric Unlock**: Protects a locally generated wrapping secret in `expo-secure-store` (`requireAuthentication: true`) wrapped around the live MEK with AES-256-GCM bound to `userId`. Master Password is never persisted anywhere on disk.
- **Mobile Runtime Security**: Background/inactivity auto-lock with volatile key scrubbing (`scrubBytes`), Android screenshot prevention (`FLAG_SECURE` via `expo-screen-capture`), best-effort 30s clipboard auto-clear (`expo-clipboard`), privacy-safe opt-in notifications (`expo-notifications`), and k-Anonymity HIBP SHA-1 prefix breach checks.

## Local Setup & Commands
```bash
cd apps/mobile
npm install --legacy-peer-deps
cp .env.example .env
# Edit EXPO_PUBLIC_API_URL to your backend API (e.g. http://10.0.2.2:5000/api for Android emulator)

npm run typecheck
npm test
npx expo export --platform android --output-dir dist-android
npx expo prebuild --platform android --no-install
```

## Notes on Physical Device Testing
- Use your HTTPS production API URL or host LAN IP in `EXPO_PUBLIC_API_URL` (emulators on Android map host localhost to `10.0.2.2`).
- Never publish test builds to app stores without production signing configuration.

