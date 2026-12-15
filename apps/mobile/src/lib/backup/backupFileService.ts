import {
  BackupRestoreError,
  buildBackupFilename,
  isSupportedBackupFilename,
} from '../crypto/backup';
import { sha256Hex, utf8ToBytes } from '../crypto/core';
import { runWithSystemPickerBypass } from '../security/autoLockGuard';
import { logRestoreStage } from '../diagnostics/devLogger';

function getPlatformOS(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    return String(rn?.Platform?.OS || 'node');
  } catch {
    return 'node';
  }
}

function getNativeVaultifyCrypto(): {
  readContentUriUtf8?: (uri: string) => Promise<string>;
  writeContentUriUtf8?: (uri: string, content: string) => Promise<boolean>;
  inspectUriFile?: (uri: string) => Promise<{ byteSize: number; sha256: string }>;
  derivePbkdf2Sha256?: (...args: any[]) => Promise<string>;
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    return rn?.NativeModules?.VaultifyCrypto || null;
  } catch {
    return null;
  }
}

function getExpoModernFileSystem(): { File?: new (...uris: string[]) => { text: () => Promise<string> } } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-file-system');
  } catch {
    return null;
  }
}

function getExpoFileSystem(): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-file-system/legacy');
}

function getDocumentPicker(): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-document-picker');
}

function getExpoSharing(): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-sharing');
}

export interface PickedBackupFile {
  uri: string;
  name: string;
  size?: number;
  cachedSize?: number;
  sha256?: string;
  mimeType?: string;
}

export interface BackupFileIo {
  pickBackupDocument: () => Promise<PickedBackupFile | null>;
  readBackupUriText: (uri: string) => Promise<string>;
}

export interface AndroidUriBridgeDeps {
  platformOS?: string;
  readFileSystem?: (uri: string) => Promise<string>;
  readModernFile?: (uri: string) => Promise<string>;
  writeFileSystem?: (uri: string, content: string) => Promise<void>;
  readSaf?: (uri: string) => Promise<string>;
  readNativeContentUri?: (uri: string) => Promise<string>;
  writeNativeContentUri?: (uri: string, content: string) => Promise<boolean>;
}

function mapNativeStorageError(nativeErr: any, fallbackMessage: string): BackupRestoreError {
  const code = String(nativeErr?.code || '');
  const message = typeof nativeErr?.message === 'string' ? nativeErr.message : '';
  if (code === 'STORAGE_PERMISSION_DENIED' || message.toLowerCase().includes('permission')) {
    return new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      'Storage permission or access failure: permission denied accessing selected file.'
    );
  }
  if (code === 'STORAGE_FILE_NOT_FOUND') {
    return new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      'Storage access failure: selected backup file could not be found or opened.'
    );
  }
  if (message) {
    return new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      `Storage access failure: ${message}`
    );
  }
  return new BackupRestoreError('STORAGE_ACCESS_ERROR', fallbackMessage);
}

/**
 * Reads text safely from a file:// path or Android content:// URI (Downloads, WhatsApp, SAF).
 */
export async function readAndroidOrCacheUri(
  uri: string,
  deps: AndroidUriBridgeDeps = {}
): Promise<string> {
  if (!uri || !uri.trim()) {
    throw new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      'Storage permission or access failure: missing file URI.'
    );
  }

  const cleanUri = uri.trim();
  const uriScheme = cleanUri.includes(':') ? cleanUri.split(':')[0].toLowerCase() : 'path';
  const os = deps.platformOS ?? getPlatformOS();
  const FileSystem =
    deps.readFileSystem && deps.readSaf ? null : (() => { try { return getExpoFileSystem(); } catch { return null; } })();
  const readFs =
    deps.readFileSystem ??
    ((u: string) => {
      if (!FileSystem?.readAsStringAsync) throw new Error('FileSystem unavailable');
      return FileSystem.readAsStringAsync(u);
    });
  const modernFs = deps.readModernFile ? null : getExpoModernFileSystem();
  const readModern =
    deps.readModernFile ??
    (typeof modernFs?.File === 'function'
      ? async (u: string) => {
          const ModernFile = modernFs.File!;
          return new ModernFile(u).text();
        }
      : undefined);
  const nativeMod = deps.readNativeContentUri ? null : getNativeVaultifyCrypto();
  const readNative =
    deps.readNativeContentUri ??
    (typeof nativeMod?.readContentUriUtf8 === 'function'
      ? (u: string) => nativeMod.readContentUriUtf8!(u)
      : undefined);
  const readSaf =
    deps.readSaf ??
    (FileSystem?.StorageAccessFramework?.readAsStringAsync
      ? (u: string) => FileSystem.StorageAccessFramework.readAsStringAsync(u)
      : undefined);

  logRestoreStage('uri_read_start', {
    platform: os,
    uriScheme,
    hasReadNative: Boolean(readNative),
    hasReadFs: Boolean(deps.readFileSystem || FileSystem?.readAsStringAsync),
    hasReadModern: Boolean(readModern),
    hasReadSaf: Boolean(readSaf),
  });

function logUriReadSuccess(reader: string, content: string): string {
  const bytesRead = utf8ToBytes(content).byteLength;
  const charCount = content.length;
  const contentSha256 = sha256Hex(content);
  logRestoreStage('uri_read_ok', {
    reader,
    bytesRead,
    charCount,
    contentSha256,
  });
  return content;
}

  // For Android content:// URIs, try ContentResolver first (handles Downloads, WhatsApp, and OEM providers
  // whose authorities Expo FileSystem rejects as non-externalstorage SAF URIs).
  if (os === 'android' && cleanUri.startsWith('content://') && readNative) {
    try {
      const content = await readNative(cleanUri);
      return logUriReadSuccess('native_content_resolver', content);
    } catch (nativeErr: any) {
      logRestoreStage('uri_read_native_err', {
        code: String(nativeErr?.code || ''),
        message: String(nativeErr?.message || ''),
      });
      if (
        String(nativeErr?.code || '') === 'STORAGE_PERMISSION_DENIED' ||
        String(nativeErr?.code || '') === 'STORAGE_FILE_NOT_FOUND'
      ) {
        throw mapNativeStorageError(
          nativeErr,
          'Storage permission or access failure reading the selected backup file.'
        );
      }
      // Otherwise also try FileSystem / modern File / SAF below before giving up
    }
  }

  try {
    const content = await readFs(cleanUri);
    return logUriReadSuccess('expo_fs_legacy', content);
  } catch (primaryErr) {
    logRestoreStage('uri_read_fs_err', {
      uriScheme,
      message: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    });

    if (readModern) {
      try {
        const modernContent = await readModern(cleanUri);
        return logUriReadSuccess('expo_file_v19', modernContent);
      } catch (modernErr) {
        logRestoreStage('uri_read_modern_err', {
          message: modernErr instanceof Error ? modernErr.message : String(modernErr),
        });
      }
    }

    if (os === 'android') {
      if (readNative) {
        try {
          const content = await readNative(cleanUri);
          return logUriReadSuccess('native_content_resolver_fallback', content);
        } catch (nativeErr: any) {
          if (readSaf) {
            try {
              const safContent = await readSaf(cleanUri);
              return logUriReadSuccess('expo_saf_fallback', safContent);
            } catch {
              throw mapNativeStorageError(
                nativeErr,
                'Storage permission or access failure: unable to read the selected backup file.'
              );
            }
          }
          throw mapNativeStorageError(
            nativeErr,
            'Storage permission or access failure: unable to read the selected backup file.'
          );
        }
      }

      if (readSaf) {
        try {
          const safContent = await readSaf(cleanUri);
          return logUriReadSuccess('expo_saf', safContent);
        } catch {
          // Fall through cleanly
        }
      }
    }

    const msg = primaryErr instanceof Error ? primaryErr.message : '';
    if (msg.toLowerCase().includes('permission')) {
      throw new BackupRestoreError(
        'STORAGE_ACCESS_ERROR',
        'Storage permission or access failure reading the selected backup file.'
      );
    }
    throw new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      msg
        ? `Storage permission or access failure: ${msg}`
        : 'Storage permission or access failure: unable to read the selected backup file.'
    );
  }
}

/**
 * Writes UTF-8 backup JSON to an Android SAF content:// URI, falling back to native
 * ContentResolver.openOutputStream when Expo FileSystem rejects non-externalstorage providers.
 */
export async function writeSafContentUri(
  safUri: string,
  jsonText: string,
  deps: AndroidUriBridgeDeps = {}
): Promise<void> {
  const os = deps.platformOS ?? getPlatformOS();
  const FileSystem = deps.writeFileSystem ? null : (() => { try { return getExpoFileSystem(); } catch { return null; } })();
  const writeFs =
    deps.writeFileSystem ??
    ((u: string, c: string) => {
      if (!FileSystem?.writeAsStringAsync) throw new Error('FileSystem unavailable');
      return FileSystem.writeAsStringAsync(u, c);
    });
  const nativeMod = deps.writeNativeContentUri ? null : getNativeVaultifyCrypto();
  const writeNative =
    deps.writeNativeContentUri ??
    (typeof nativeMod?.writeContentUriUtf8 === 'function'
      ? (u: string, c: string) => nativeMod.writeContentUriUtf8!(u, c)
      : undefined);

  try {
    await writeFs(safUri, jsonText);
    return;
  } catch (fsErr) {
    if (os === 'android' && writeNative) {
      try {
        await writeNative(safUri, jsonText);
        return;
      } catch (nativeErr: any) {
        throw mapNativeStorageError(
          nativeErr,
          'Storage permission or access failure writing encrypted backup file.'
        );
      }
    }
    const msg = fsErr instanceof Error ? fsErr.message : '';
    throw new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      msg
        ? `Storage permission or access failure while saving backup: ${msg}`
        : 'Storage permission or access failure while saving encrypted backup.'
    );
  }
}

export interface PickBackupDocumentDeps {
  platformOS?: string;
  getDocumentAsync?: (options: {
    type: string | string[];
    copyToCacheDirectory: boolean;
    multiple: boolean;
  }) => Promise<any>;
  bypassAutoLock?: <T>(fn: () => Promise<T>) => Promise<T>;
  inspectUriFile?: (uri: string) => Promise<{ byteSize: number; sha256: string } | null>;
  getFileInfoAsync?: (uri: string) => Promise<{ exists: boolean; size?: number } | null>;
}

function extractDecodedFilenameFromUri(uri: unknown): string {
  if (typeof uri !== 'string' || !uri.trim()) return '';
  let decoded = uri.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep original if malformed percent-encoding
  }
  const lastSegment = decoded.split(/[/:]/).filter(Boolean).pop() || '';
  return lastSegment.trim();
}

function hasExplicitExtension(name: string): boolean {
  return /\.[a-z0-9]{1,10}(?:\s*\(\d+\))?$/i.test(name.trim());
}

function isOpaqueContentStreamAllowed(
  name: string,
  uri: string,
  mimeType?: string | null
): boolean {
  if (!uri.startsWith('content://') || hasExplicitExtension(name)) {
    return false;
  }
  const lowerMime = String(mimeType || '').toLowerCase();
  if (!lowerMime || lowerMime === 'application/octet-stream' || lowerMime.startsWith('text/')) {
    return true;
  }
  return false;
}

async function inspectPickedFileMetadata(
  uri: string,
  deps: PickBackupDocumentDeps
): Promise<{ byteSize: number | null; sha256: string | null }> {
  if (deps.inspectUriFile) {
    try {
      const inspected = await deps.inspectUriFile(uri);
      if (inspected) {
        return {
          byteSize: typeof inspected.byteSize === 'number' ? inspected.byteSize : null,
          sha256: inspected.sha256 || null,
        };
      }
    } catch {
      // Fall through to FileSystem metadata
    }
  } else {
    const nativeCrypto = getNativeVaultifyCrypto();
    if (typeof nativeCrypto?.inspectUriFile === 'function') {
      try {
        const inspected = await nativeCrypto.inspectUriFile(uri);
        if (inspected) {
          return {
            byteSize: typeof inspected.byteSize === 'number' ? inspected.byteSize : null,
            sha256: inspected.sha256 || null,
          };
        }
      } catch {
        // Fall through to FileSystem metadata
      }
    }
  }

  try {
    const info = deps.getFileInfoAsync
      ? await deps.getFileInfoAsync(uri)
      : await getExpoFileSystem().getInfoAsync?.(uri, { size: true });
    if (info && typeof info.size === 'number') {
      return { byteSize: info.size, sha256: null };
    }
  } catch {
    // Ignore info unavailability in non-FS test runtimes
  }
  return { byteSize: null, sha256: null };
}

/**
 * Opens Android SAF / system document picker with wildcard MIME type (single filter avoids
 * Intent.EXTRA_MIME_TYPES filtering out `.vaultify.json` inside Downloads/subfolders
 * on Android 14 / OEM providers) and reads content:// URIs natively on Android
 * without requiring cache-directory duplication.
 */
export async function pickBackupDocument(
  deps: PickBackupDocumentDeps = {}
): Promise<PickedBackupFile | null> {
  const os = deps.platformOS ?? getPlatformOS();
  const bypass = deps.bypassAutoLock ?? runWithSystemPickerBypass;
  const nativeCrypto = getNativeVaultifyCrypto();
  const getDoc =
    deps.getDocumentAsync ??
    ((options: { type: string | string[]; copyToCacheDirectory: boolean; multiple: boolean }) =>
      getDocumentPicker().getDocumentAsync(options));

  logRestoreStage('picker_prepare', {
    platform: os,
    hasNativeCrypto: Boolean(nativeCrypto),
    hasReadContentUriUtf8: typeof nativeCrypto?.readContentUriUtf8 === 'function',
    hasInspectUriFile: typeof nativeCrypto?.inspectUriFile === 'function',
    hasDerivePbkdf2: typeof nativeCrypto?.derivePbkdf2Sha256 === 'function',
  });

  return bypass(async () => {
    let pick: any;
    let copyMode: 'cache' | 'raw_uri' = 'cache';
    try {
      // Single `*/*` wildcard prevents Android Intent.EXTRA_MIME_TYPES from greying out `.vaultify.json`.
      // Using `copyToCacheDirectory: true` copies the stream inside OnActivityResult while SAF grant is live.
      pick = await getDoc({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
    } catch (primaryErr: any) {
      const code = String(primaryErr?.code || '');
      const msg = String(primaryErr?.message || '');
      logRestoreStage('picker_cache_copy_err', { code, message: msg });
      if (code === 'STORAGE_PERMISSION_DENIED' || msg.toLowerCase().includes('permission')) {
        throw mapNativeStorageError(
          primaryErr,
          'Storage permission or access failure opening the backup file picker.'
        );
      }
      // Retry without cache copy for OEM providers that reject automatic cache duplication
      copyMode = 'raw_uri';
      try {
        pick = await getDoc({
          type: '*/*',
          copyToCacheDirectory: false,
          multiple: false,
        });
      } catch (fallbackErr) {
        logRestoreStage('picker_raw_err', {
          code: String((fallbackErr as any)?.code || ''),
          message: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
        });
        throw mapNativeStorageError(
          fallbackErr,
          'Storage permission or access failure opening the backup file picker.'
        );
      }
    }

    const assetCount = Array.isArray(pick?.assets) ? pick.assets.length : 0;
    const rawAsset = pick?.assets?.[0];
    const assetUri = rawAsset?.uri ? String(rawAsset.uri) : '';
    const uriScheme = assetUri.includes(':') ? assetUri.split(':')[0].toLowerCase() : 'none';
    const rawName = typeof rawAsset?.name === 'string' ? rawAsset.name.trim() : '';
    const uriName = extractDecodedFilenameFromUri(assetUri);

    let name = rawName || uriName || 'vaultify-backup.vaultify.json';
    if (
      rawName &&
      !isSupportedBackupFilename(rawName, rawAsset?.mimeType) &&
      !hasExplicitExtension(rawName) &&
      uriName &&
      isSupportedBackupFilename(uriName, rawAsset?.mimeType)
    ) {
      name = uriName;
    }

    const originalAssetSize = typeof rawAsset?.size === 'number' ? rawAsset.size : null;
    const fileMeta = assetUri
      ? await inspectPickedFileMetadata(assetUri, deps)
      : { byteSize: null, sha256: null };

    logRestoreStage('picker_result', {
      copyMode,
      canceled: Boolean(pick?.canceled),
      assetCount,
      selectedFilename: rawAsset ? name : null,
      uriScheme,
      originalAssetSize,
      cachedFileSizeBytes: fileMeta.byteSize,
      fileSha256: fileMeta.sha256,
      sizeMatchesOriginal:
        originalAssetSize !== null && fileMeta.byteSize !== null
          ? originalAssetSize === fileMeta.byteSize
          : null,
      mimeType: rawAsset?.mimeType ? String(rawAsset.mimeType) : null,
    });

    if (!pick || pick.canceled || !assetUri) {
      return null;
    }

    const asset = rawAsset;
    const supported =
      isSupportedBackupFilename(name, asset.mimeType) ||
      isOpaqueContentStreamAllowed(name, assetUri, asset.mimeType);

    if (!supported) {
      logRestoreStage('picker_rejected_extension', {
        selectedFilename: name,
        mimeType: asset.mimeType ? String(asset.mimeType) : null,
      });
      throw new BackupRestoreError(
        'INVALID_BACKUP_FILE',
        'Invalid backup file: select a .vaultify.json or .json backup file.'
      );
    }

    if (
      originalAssetSize !== null &&
      originalAssetSize > 0 &&
      fileMeta.byteSize !== null &&
      fileMeta.byteSize !== originalAssetSize
    ) {
      logRestoreStage('picker_size_mismatch_detected', {
        selectedFilename: name,
        originalAssetSize,
        cachedFileSizeBytes: fileMeta.byteSize,
        copyMode,
      });
    }

    return {
      uri: assetUri,
      name,
      size: asset.size,
      cachedSize: fileMeta.byteSize ?? undefined,
      sha256: fileMeta.sha256 ?? undefined,
      mimeType: asset.mimeType,
    };
  });
}

export const mobileBackupFileIo: BackupFileIo = {
  pickBackupDocument: () => pickBackupDocument(),

  async readBackupUriText(uri: string): Promise<string> {
    try {
      return await readAndroidOrCacheUri(uri);
    } finally {
      if (uri.includes('/cache/DocumentPicker/')) {
        try {
          const fs = getExpoFileSystem();
          await fs?.deleteAsync?.(uri, { idempotent: true });
        } catch {
          // Best-effort cache cleanup
        }
      }
    }
  },
};

export async function writeAndExportBackupFile(
  jsonText: string,
  options: { saveToFolder?: boolean } = {}
): Promise<{ filename: string; locationLabel: string }> {
  const filename = buildBackupFilename();
  const FileSystem = getExpoFileSystem();
  const os = getPlatformOS();

  if (options.saveToFolder && os === 'android' && FileSystem.StorageAccessFramework) {
    return runWithSystemPickerBypass(async () => {
      const permissions =
        await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permissions.granted || !permissions.directoryUri) {
        throw new BackupRestoreError(
          'CANCELLED',
          'Folder selection cancelled before saving backup.'
        );
      }
      const safFileUri = await FileSystem.StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        filename,
        'application/json'
      );
      await writeSafContentUri(safFileUri, jsonText);
      return {
        filename,
        locationLabel: 'Saved to selected Android folder',
      };
    });
  }

  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) {
    throw new BackupRestoreError(
      'STORAGE_ACCESS_ERROR',
      'Storage permission or access failure: writable app directory unavailable.'
    );
  }
  const target = `${dir}${filename}`;
  await FileSystem.writeAsStringAsync(target, jsonText);

  const Sharing = getExpoSharing();
  if (await Sharing.isAvailableAsync()) {
    await runWithSystemPickerBypass(async () => {
      await Sharing.shareAsync(target, {
        mimeType: 'application/json',
        dialogTitle: 'Save Encrypted Vaultify Backup (.vaultify.json)',
      });
    });
    return {
      filename,
      locationLabel: 'Exported via Share Sheet',
    };
  }

  return {
    filename,
    locationLabel: 'Saved to app backup directory',
  };
}

