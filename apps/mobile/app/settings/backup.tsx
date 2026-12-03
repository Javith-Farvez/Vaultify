import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Download, Upload } from 'lucide-react-native';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import {
  exportMobileEncryptedBackup,
  importMobileEncryptedBackup,
} from '../../src/lib/crypto/backup';

export default function BackupRestoreScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const importItems = useAppStore((s) => s.importItems);

  const [exportPassword, setExportPassword] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExport = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const json = await exportMobileEncryptedBackup(items, exportPassword);
      const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!dir) throw new Error('Writable device directory unavailable');
      const target = `${dir}vaultify-backup-${Date.now()}.vaultify.json`;
      await FileSystem.writeAsStringAsync(target, json);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(target, {
          mimeType: 'application/json',
          dialogTitle: 'Save Encrypted Vaultify Backup',
        });
      }
      setExportPassword('');
      setStatusMsg(`Encrypted backup created (${items.length} items).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup export failed');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: ['application/json', '*/*'],
        copyToCacheDirectory: true,
      });
      if (pick.canceled || !pick.assets?.[0]?.uri) {
        setBusy(false);
        return;
      }
      const raw = await FileSystem.readAsStringAsync(pick.assets[0].uri);
      const restored = await importMobileEncryptedBackup(raw, importPassword);
      const summary = await importItems(restored);
      setImportPassword('');
      setStatusMsg(
        `Non-destructive merge complete: ${summary.added} added, ${summary.updated} updated.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup restore failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Pressable
          onPress={() => router.back()}
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.cardBorder,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ArrowLeft size={18} color={palette.text} />
        </Pressable>
        <Text style={{ color: palette.text, fontSize: 22, fontWeight: '800' }}>
          Encrypted Backup & Restore
        </Text>
      </View>

      {statusMsg ? (
        <BrandCard style={{ marginBottom: 12, backgroundColor: palette.primarySoft, borderColor: palette.primary }}>
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>{statusMsg}</Text>
        </BrandCard>
      ) : null}

      {errorMsg ? (
        <BrandCard style={{ marginBottom: 12, backgroundColor: palette.dangerSoft, borderColor: palette.danger }}>
          <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '700' }}>{errorMsg}</Text>
        </BrandCard>
      ) : null}

      <BrandCard style={{ marginBottom: 16 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
          Export Encrypted Backup (.vaultify.json)
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
          Encrypted with AES-256-GCM + SHA-256 integrity verification using your backup passphrase.
        </Text>
        <BrandInput
          label="Backup Passphrase (min 8 chars)"
          value={exportPassword}
          onChangeText={setExportPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Strong backup passphrase"
        />
        <BrandButton
          title={`Export ${items.length} Encrypted Items`}
          loading={busy}
          icon={<Download size={16} color={palette.onPrimary} />}
          onPress={handleExport}
        />
      </BrandCard>

      <BrandCard>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
          Restore Encrypted Backup
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
          Verifies format version, SHA-256 envelope digest, and AES-GCM tag before merging items non-destructively.
        </Text>
        <BrandInput
          label="Backup Passphrase"
          value={importPassword}
          onChangeText={setImportPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Passphrase used when exporting"
        />
        <BrandButton
          title="Select Backup File & Restore"
          variant="secondary"
          loading={busy}
          icon={<Upload size={16} color={palette.text} />}
          onPress={handleImport}
        />
      </BrandCard>
    </ScreenShell>
  );
}

