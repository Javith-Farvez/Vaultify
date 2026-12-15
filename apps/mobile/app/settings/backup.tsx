import React, { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderDown,
  ShieldCheck,
  Upload,
} from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import {
  BackupRestoreError,
  computeBackupCategoryCounts,
  exportMobileEncryptedBackup,
} from '../../src/lib/crypto/backup';
import {
  mobileBackupFileIo,
  writeAndExportBackupFile,
} from '../../src/lib/backup/backupFileService';
import {
  commitStagedBackupRestore,
  formatReadableRestoreError,
  prepareBackupForRestore,
  RestoreCompletionSummary,
  RestoreStage,
  StagedBackupPreview,
} from '../../src/lib/backup/restoreController';
import { logRestoreStage } from '../../src/lib/diagnostics/devLogger';

export default function BackupRestoreScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const status = useAppStore((s) => s.status);
  const touchActivity = useAppStore((s) => s.touchActivity);

  const actionInFlightRef = useRef(false);
  const [exportPassword, setExportPassword] = useState('');
  const [showExportPw, setShowExportPw] = useState(false);
  const [importPassword, setImportPassword] = useState('');
  const [showImportPw, setShowImportPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoreStage, setRestoreStage] = useState<RestoreStage | null>(null);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);
  const [restoreSummary, setRestoreSummary] = useState<RestoreCompletionSummary | null>(null);
  const [stagedPreview, setStagedPreview] = useState<StagedBackupPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const categoryCounts = computeBackupCategoryCounts(items);

  const runExport = async (saveToFolder: boolean) => {
    if (actionInFlightRef.current || busy) return;
    actionInFlightRef.current = true;
    setErrorMsg(null);
    setExportStatusMsg(null);
    setBusy(true);

    try {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const json = await exportMobileEncryptedBackup(items, exportPassword);
      const { filename, locationLabel } = await writeAndExportBackupFile(json, { saveToFolder });
      setExportPassword('');
      const emptyNote = items.length === 0 ? ' (Empty vault backup — 0 records)' : '';
      setExportStatusMsg(
        `Encrypted backup saved (${filename}, ${items.length} records, ${locationLabel})${emptyNote}.`
      );
    } catch (err) {
      if (err instanceof BackupRestoreError && err.code === 'CANCELLED') {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Backup export failed');
      }
    } finally {
      actionInFlightRef.current = false;
      setBusy(false);
    }
  };

  const commitRestore = async (preview: StagedBackupPreview, mode: 'merge' | 'replace') => {
    const summary = await commitStagedBackupRestore({
      staged: preview,
      mode,
      restoreBackup,
      isLockedAfterRestore: () => useAppStore.getState().status !== 'unlocked',
      onStage: (stage) => setRestoreStage(stage),
    });
    setImportPassword('');
    setStagedPreview(null);
    setRestoreSummary(summary);
  };

  const handleSelectAndInspectRestore = async () => {
    if (actionInFlightRef.current || busy) return;
    Keyboard.dismiss();
    logRestoreStage('ui_select_restore_pressed', {
      status,
      existingItemsCount: items.length,
      hasPassphraseInput: importPassword.length > 0,
    });
    if (status !== 'unlocked') {
      setErrorMsg('Vault must be unlocked before restoring a backup. Unlock your vault and try again.');
      return;
    }
    touchActivity();
    actionInFlightRef.current = true;
    setErrorMsg(null);
    setExportStatusMsg(null);
    setRestoreSummary(null);
    setStagedPreview(null);
    setBusy(true);

    try {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const preview = await prepareBackupForRestore({
        backupPassword: importPassword,
        existingItems: items,
        fileIo: mobileBackupFileIo,
        onStage: (stage) => setRestoreStage(stage),
      });
      touchActivity();

      if (!preview) {
        return;
      }

      // Always display selected filename, verified byte size, and SHA-256 before committing restore.
      logRestoreStage('ui_awaiting_restore_confirmation', {
        selectedFilename: preview.filename,
        fileSizeBytes: preview.fileSizeBytes,
        sha256: preview.sha256,
        backupItems: preview.inspection.itemCount,
        existingVaultCount: preview.existingVaultCount,
        overlappingCount: preview.overlappingCount,
      });
      setStagedPreview(preview);
    } catch (err) {
      setErrorMsg(formatReadableRestoreError(err));
    } finally {
      actionInFlightRef.current = false;
      setBusy(false);
      setRestoreStage(null);
    }
  };

  const handleConfirmedRestore = async (mode: 'merge' | 'replace') => {
    if (!stagedPreview || actionInFlightRef.current || busy) return;
    Keyboard.dismiss();
    touchActivity();
    logRestoreStage('ui_confirm_restore_pressed', {
      mode,
      backupItems: stagedPreview.inspection.itemCount,
    });
    actionInFlightRef.current = true;
    setErrorMsg(null);
    setBusy(true);
    try {
      await commitRestore(stagedPreview, mode);
    } catch (err) {
      setErrorMsg(formatReadableRestoreError(err));
    } finally {
      actionInFlightRef.current = false;
      setBusy(false);
      setRestoreStage(null);
    }
  };

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Pressable
          onPress={() => !busy && router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.cardBorder,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ArrowLeft size={20} color={palette.text} />
        </Pressable>
        <Text style={{ color: palette.text, fontSize: 22, fontWeight: '800' }}>
          Encrypted Backup & Restore
        </Text>
      </View>

      {restoreStage ? (
        <BrandCard
          style={{
            marginBottom: 12,
            backgroundColor: palette.surfaceAlt,
            borderColor: palette.primary,
          }}
        >
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>
            {restoreStage}...
          </Text>
        </BrandCard>
      ) : null}

      {exportStatusMsg ? (
        <BrandCard
          style={{
            marginBottom: 12,
            backgroundColor: palette.primarySoft,
            borderColor: palette.primary,
          }}
        >
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>
            {exportStatusMsg}
          </Text>
        </BrandCard>
      ) : null}

      {restoreSummary ? (
        <BrandCard
          style={{
            marginBottom: 14,
            backgroundColor: palette.primarySoft,
            borderColor: palette.primary,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <CheckCircle2 size={18} color={palette.primary} />
            <Text style={{ color: palette.primary, fontSize: 15, fontWeight: '800' }}>
              Backup restored successfully
            </Text>
          </View>
          <Text style={{ color: palette.text, fontSize: 12, lineHeight: 18 }}>
            File: {restoreSummary.filename} ({restoreSummary.fileSizeBytes.toLocaleString()} bytes)
            {'\n'}SHA-256: {restoreSummary.sha256}
            {'\n'}Backup Created: {new Date(restoreSummary.exportedAt).toLocaleString()}
            {'\n'}Restored Records: {restoreSummary.restoredCount} ({restoreSummary.addedCount} added,{' '}
            {restoreSummary.updatedCount} updated; total vault: {restoreSummary.totalVaultCount})
            {'\n'}Status:{' '}
            {restoreSummary.requiresUnlock
              ? 'Vault requires unlock to view records.'
              : restoreSummary.synced
                ? 'Vault unlocked & synced.'
                : 'Vault unlocked (saved encrypted locally; pending cloud sync).'}
          </Text>
          <View style={{ marginTop: 12 }}>
            <BrandButton
              title={restoreSummary.requiresUnlock ? 'Unlock Vault' : 'View Vault Dashboard'}
              onPress={() =>
                router.replace(restoreSummary.requiresUnlock ? '/(auth)/unlock' : '/(tabs)/dashboard')
              }
            />
          </View>
        </BrandCard>
      ) : null}

      {errorMsg ? (
        <BrandCard
          style={{
            marginBottom: 12,
            backgroundColor: palette.dangerSoft,
            borderColor: palette.danger,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} color={palette.danger} />
            <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '700', flex: 1 }}>
              {errorMsg}
            </Text>
          </View>
        </BrandCard>
      ) : null}

      {stagedPreview ? (
        <BrandCard
          style={{
            marginBottom: 16,
            borderColor: palette.warning,
            backgroundColor: palette.warningSoft,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <ShieldCheck size={18} color={palette.warning} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
              {stagedPreview.existingVaultCount > 0
                ? 'Confirm Restore Into Existing Vault'
                : 'Confirm Encrypted Backup Restore'}
            </Text>
          </View>
          <Text style={{ color: palette.text, fontSize: 12, lineHeight: 18, marginBottom: 12 }}>
            Backup File: {stagedPreview.filename}
            {'\n'}File Size: {stagedPreview.fileSizeBytes.toLocaleString()} bytes
            {'\n'}SHA-256: {stagedPreview.sha256}
            {'\n'}Created: {new Date(stagedPreview.inspection.exportedAt).toLocaleString()}
            {'\n'}Backup Records: {stagedPreview.inspection.itemCount} (Logins:{' '}
            {stagedPreview.inspection.categories.logins}, Notes:{' '}
            {stagedPreview.inspection.categories.notes}, Identities:{' '}
            {stagedPreview.inspection.categories.identities}, Cards:{' '}
            {stagedPreview.inspection.categories.cards})
            {'\n'}Current Vault: {stagedPreview.existingVaultCount} records (
            {stagedPreview.overlappingCount} matching IDs)
          </Text>
          <BrandButton
            title={
              stagedPreview.existingVaultCount > 0
                ? 'Confirm Non-Destructive Merge'
                : `Confirm Restore (${stagedPreview.inspection.itemCount} Records)`
            }
            loading={busy}
            disabled={busy}
            onPress={() => handleConfirmedRestore('merge')}
          />
          {stagedPreview.existingVaultCount > 0 ? (
            <>
              <View style={{ height: 8 }} />
              <BrandButton
                title="Overwrite Existing Vault With Backup"
                variant="danger"
                loading={busy}
                disabled={busy}
                onPress={() => handleConfirmedRestore('replace')}
              />
            </>
          ) : null}
          <View style={{ height: 8 }} />
          <BrandButton
            title="Select Another Backup File"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setStagedPreview(null);
              handleSelectAndInspectRestore();
            }}
          />
          <View style={{ height: 8 }} />
          <BrandButton
            title="Cancel Restore (Keep Existing Vault)"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setStagedPreview(null);
              setErrorMsg('Restore cancelled; existing vault data was preserved.');
            }}
          />
        </BrandCard>
      ) : null}

      <BrandCard style={{ marginBottom: 16 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
          Export Encrypted Backup (.vaultify.json)
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 8 }}>
          AES-256-GCM + PBKDF2-HMAC-SHA256 (600,000 iterations) + SHA-256 integrity digest.
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 11, marginBottom: 10 }}>
          Vault Records: {items.length} (Logins: {categoryCounts.logins}, Notes:{' '}
          {categoryCounts.notes}, Identities: {categoryCounts.identities}, Cards:{' '}
          {categoryCounts.cards})
        </Text>
        {items.length === 0 ? (
          <Text style={{ color: palette.warning, fontSize: 12, fontWeight: '700', marginBottom: 10 }}>
            Warning: Your vault currently has 0 records. Exporting now creates an empty backup.
          </Text>
        ) : null}
        <BrandInput
          label="Backup Passphrase (min 8 chars)"
          value={exportPassword}
          onChangeText={setExportPassword}
          editable={!busy}
          secureTextEntry={!showExportPw}
          autoCapitalize="none"
          placeholder="Strong backup passphrase"
          rightElement={
            <Pressable
              onPress={() => setShowExportPw((v) => !v)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showExportPw ? 'Hide export passphrase' : 'Show export passphrase'}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              {showExportPw ? (
                <EyeOff size={18} color={palette.textMuted} />
              ) : (
                <Eye size={18} color={palette.textMuted} />
              )}
            </Pressable>
          }
        />
        <BrandButton
          title={`Export & Share (${items.length} Encrypted Items)`}
          loading={busy}
          disabled={busy}
          icon={<Download size={16} color={palette.onPrimary} />}
          onPress={() => runExport(false)}
        />
        {Platform.OS === 'android' ? (
          <View style={{ marginTop: 8 }}>
            <BrandButton
              title="Save Directly to Device Folder"
              variant="secondary"
              loading={busy}
              disabled={busy}
              icon={<FolderDown size={16} color={palette.text} />}
              onPress={() => runExport(true)}
            />
          </View>
        ) : null}
      </BrandCard>

      <BrandCard>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
          Restore Encrypted Backup
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
          Reads Android Storage Access Framework files (.vaultify.json), verifies format, digest,
          passphrase, and record schemas before committing. Current state:{' '}
          {status === 'unlocked' ? 'Unlocked' : 'Locked'}.
        </Text>
        <BrandInput
          label="Backup Passphrase"
          value={importPassword}
          onChangeText={setImportPassword}
          editable={!busy}
          secureTextEntry={!showImportPw}
          autoCapitalize="none"
          placeholder="Passphrase used when exporting"
          rightElement={
            <Pressable
              onPress={() => setShowImportPw((v) => !v)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showImportPw ? 'Hide import passphrase' : 'Show import passphrase'}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              {showImportPw ? (
                <EyeOff size={18} color={palette.textMuted} />
              ) : (
                <Eye size={18} color={palette.textMuted} />
              )}
            </Pressable>
          }
        />
        <BrandButton
          title={busy && restoreStage ? restoreStage : 'Select Backup File & Restore'}
          variant="secondary"
          loading={busy}
          disabled={busy}
          icon={<Upload size={16} color={palette.text} />}
          onPress={handleSelectAndInspectRestore}
        />
      </BrandCard>
    </ScreenShell>
  );
}
