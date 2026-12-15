import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CreditCard,
  FileText,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, ScreenHeader, VaultItemRow, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { analyzeVaultHealth } from '../../src/lib/security/passwordHealth';

export default function DashboardScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const items = useAppStore((s) => s.items);
  const syncState = useAppStore((s) => s.syncState);
  const syncFailureKind = useAppStore((s) => s.syncFailureKind);
  const syncError = useAppStore((s) => s.syncError);
  const hasUnsyncedChanges = useAppStore((s) => s.hasUnsyncedChanges);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const syncVault = useAppStore((s) => s.syncVault);
  const lockVault = useAppStore((s) => s.lockVault);
  const resolveConflictUseRemote = useAppStore((s) => s.resolveConflictUseRemote);
  const resolveConflictForceLocal = useAppStore((s) => s.resolveConflictForceLocal);

  const counts = useMemo(
    () => ({
      logins: items.filter((i) => i.type === 'login').length,
      notes: items.filter((i) => i.type === 'note').length,
      identities: items.filter((i) => i.type === 'identity').length,
      cards: items.filter((i) => i.type === 'card').length,
    }),
    [items]
  );

  const health = useMemo(() => analyzeVaultHealth(items), [items]);
  const recent = items.slice(0, 4);

  return (
    <ScreenShell>
      <ScreenHeader
        title={`Hello, ${user?.name?.split(' ')[0] || 'Vault'}`}
        subtitle={`Zero-Knowledge Vault • ${items.length} encrypted records`}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => syncVault()}
              accessibilityRole="button"
              accessibilityLabel="Sync encrypted vault with backend"
              style={[styles.iconPill, { backgroundColor: palette.surface, borderColor: palette.cardBorder }]}
            >
              <RefreshCw size={20} color={palette.primary} />
            </Pressable>
            <Pressable
              onPress={() => lockVault('manual')}
              accessibilityRole="button"
              accessibilityLabel="Lock vault now"
              style={[styles.iconPill, { backgroundColor: palette.surface, borderColor: palette.cardBorder }]}
            >
              <Lock size={20} color={palette.warning} />
            </Pressable>
          </View>
        }
      />

      {syncState === 'conflict' ? (
        <BrandCard style={{ marginBottom: 14, borderColor: palette.danger, backgroundColor: palette.dangerSoft }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <AlertTriangle size={18} color={palette.danger} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14 }}>
              Sync Version Conflict Detected
            </Text>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
            {syncError || 'Another client updated the vault first.'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <BrandButton title="Use Remote" variant="secondary" onPress={resolveConflictUseRemote} />
            </View>
            <View style={{ flex: 1 }}>
              <BrandButton title="Keep Local" onPress={resolveConflictForceLocal} />
            </View>
          </View>
        </BrandCard>
      ) : null}

      {syncState === 'offline_pending' || syncState === 'server_error' || syncState === 'error' ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor:
              syncFailureKind === 'server' || syncFailureKind === 'config'
                ? palette.danger
                : palette.warning,
            backgroundColor:
              syncFailureKind === 'server' || syncFailureKind === 'config'
                ? palette.dangerSoft
                : palette.warningSoft,
          }}
        >
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>
            {syncFailureKind === 'offline' || syncState === 'offline_pending'
              ? 'Offline — Changes Waiting to Sync'
              : syncFailureKind === 'config'
                ? 'Backend Server URL Configuration Required'
                : 'Server / Database Sync Attention Needed'}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 4, marginBottom: 10 }}>
            {syncError ||
              (hasUnsyncedChanges
                ? 'Your encrypted vault changes are saved locally. Tap Retry Sync when the backend and PostgreSQL database are reachable.'
                : 'Tap Retry Sync when your server connection is ready.')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <BrandButton title="Retry Sync Now" variant="secondary" onPress={() => syncVault()} />
            </View>
            {syncFailureKind === 'config' || syncFailureKind === 'server' || syncFailureKind === 'offline' ? (
              <View style={{ flex: 1 }}>
                <BrandButton
                  title="Server Settings"
                  variant="ghost"
                  onPress={() => router.push('/settings/account')}
                />
              </View>
            ) : null}
          </View>
        </BrandCard>
      ) : null}

      <View style={styles.grid}>
        <Tile
          title="Logins"
          count={counts.logins}
          icon={<KeyRound size={20} color={palette.primary} />}
          onPress={() => router.push('/(tabs)/vault')}
        />
        <Tile
          title="Notes"
          count={counts.notes}
          icon={<FileText size={20} color={palette.accentViolet} />}
          onPress={() => router.push('/vault/notes')}
        />
        <Tile
          title="Identities"
          count={counts.identities}
          icon={<UserCheck size={20} color="#38BDF8" />}
          onPress={() => router.push('/vault/identities')}
        />
        <Tile
          title="Cards"
          count={counts.cards}
          icon={<CreditCard size={20} color={palette.warning} />}
          onPress={() => router.push('/vault/cards')}
        />
      </View>

      <BrandCard style={{ marginTop: 6, marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={22} color={palette.primary} />
            <View>
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
                Security Score: {health.overallScore}/100
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                {health.weakCount} weak • {health.reusedCount} reused •{' '}
                {lastSyncedAt ? 'Synced' : 'Ready'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => router.push('/(tabs)/security')}
            accessibilityRole="button"
            accessibilityLabel="Review security health"
            hitSlop={10}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}
          >
            <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 13 }}>Review</Text>
          </Pressable>
        </View>
      </BrandCard>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Recent Records</Text>
        <Pressable
          onPress={() => router.push('/vault/edit?type=login')}
          accessibilityRole="button"
          accessibilityLabel="Add new vault entry"
          hitSlop={10}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 6 }}
        >
          <Plus size={16} color={palette.primary} />
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 13 }}>Add Entry</Text>
        </Pressable>
      </View>

      {recent.length === 0 ? (
        <BrandCard>
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>
            Your encrypted vault is empty. Tap Add Entry to create a password, secure note, card, or identity.
          </Text>
        </BrandCard>
      ) : (
        recent.map((item) => (
          <VaultItemRow
            key={item.id}
            item={item}
            onPress={() => router.push(`/vault/${item.id}`)}
          />
        ))
      )}
    </ScreenShell>
  );
}

function Tile({
  title,
  count,
  icon,
  onPress,
}: {
  title: string;
  count: number;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  const palette = useThemePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${count} items`}
      style={[
        styles.tile,
        { backgroundColor: palette.surface, borderColor: palette.cardBorder },
      ]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        {icon}
        <Text style={{ color: palette.text, fontSize: 22, fontWeight: '900' }}>{count}</Text>
      </View>
      <Text style={{ color: palette.textMuted, fontSize: 13, fontWeight: '700', marginTop: 10 }}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  tile: {
    width: '48.4%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
});

