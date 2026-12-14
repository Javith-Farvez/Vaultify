import {
  BackupRestoreError,
  buildBackupFilename,
  isSupportedBackupFilename,
} from '../crypto/backup';
import { runWithSystemPickerBypass } from '../security/autoLockGuard';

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
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    return rn?.NativeModules?.VaultifyCrypto || null;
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
  mimeType?: string;
}

export interface BackupFileIo {
  pickBackupDocument: () => Promise<PickedBackupFile | null>;
  readBackupUriText: (uri: string) => Promise<string>;
}

export interface AndroidUriBridgeDeps {
  platformOS?: string;
  readFileSystem?: (uri: string) => Promise<string>;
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
  const os = deps.platformOS ?? getPlatformOS();
  const FileSystem =
    deps.readFileSystem && deps.readSaf ? null : (() => { try { return getExpoFileSystem(); } catch { return null; } })();
  const readFs =
    deps.readFileSystem ??
    ((u: string) => {
      if (!FileSystem?.readAsStringAsync) throw new Error('FileSystem unavailable');
      return FileSystem.readAsStringAsync(u);
    });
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

  // For Android content:// URIs, try ContentResolver first (handles Downloads, WhatsApp, and OEM providers
  // whose authorities Expo FileSystem rejects as non-externalstorage SAF URIs).
  if (os === 'android' && cleanUri.startsWith('content://') && readNative) {
    try {
      return await readNative(cleanUri);
    } catch (nativeErr: any) {
      if (
        String(nativeErr?.code || '') === 'STORAGE_PERMISSION_DENIED' ||
        String(nativeErr?.code || '') === 'STORAGE_FILE_NOT_FOUND'
      ) {
        throw mapNativeStorageError(
          nativeErr,
          'Storage permission or access failure reading the selected backup file.'
        );
      }
      // Otherwise also try FileSystem / SAF below before giving up
    }
  }

  try {
    return await readFs(cleanUri);
  } catch (primaryErr) {
    if (os === 'android') {
      if (readNative) {
        try {
          return await readNative(cleanUri);
        } catch (nativeErr: any) {
          if (readSaf) {
            try {
              return await readSaf(cleanUri);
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
          return await readSaf(cleanUri);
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

export const mobileBackupFileIo: BackupFileIo = {
  async pickBackupDocument(): Promise<PickedBackupFile | null> {
    return runWithSystemPickerBypass(async () => {
      const DocumentPicker = getDocumentPicker();
      let pick: any;
      try {
        pick = await DocumentPicker.getDocumentAsync({
          type: ['application/json', 'text/plain', '*/*'],
          copyToCacheDirectory: true,
          multiple: false,
        });
      } catch {
        // Scoped Android 14 / OEM providers can occasionally reject automatic cache copy; retry raw URI
        pick = await DocumentPicker.getDocumentAsync({
          type: ['*/*'],
          copyToCacheDirectory: false,
          multiple: false,
        });
      }

      if (pick.canceled || !pick.assets?.[0]?.uri) {
        return null;
      }

      const asset = pick.assets[0];
      const name = asset.name || 'vaultify-backup.vaultify.json';
      if (!isSupportedBackupFilename(name, asset.mimeType)) {
        throw new BackupRestoreError(
          'INVALID_BACKUP_FILE',
          'Invalid backup file: select a .vaultify.json or .json backup file.'
        );
      }

      return {
        uri: asset.uri,
        name,
        size: asset.size,
        mimeType: asset.mimeType,
      };
    });
  },

  async readBackupUriText(uri: string): Promise<string> {
    return readAndroidOrCacheUri(uri);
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

