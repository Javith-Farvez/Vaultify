import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Laptop, LogOut } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';

export default function ActiveSessionsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const sessions = useAppStore((s) => s.sessions);
  const fetchSessions = useAppStore((s) => s.fetchSessions);
  const revokeSession = useAppStore((s) => s.revokeSession);
  const revokeAllOtherSessions = useAppStore((s) => s.revokeAllOtherSessions);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchSessions().catch(() => {});
  }, [fetchSessions]);

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Pressable
          onPress={() => router.back()}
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
          Active Sessions
        </Text>
      </View>

      <View style={{ marginBottom: 14 }}>
        <BrandButton
          title="Revoke All Other Sessions"
          variant="danger"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await revokeAllOtherSessions();
            } finally {
              setBusy(false);
            }
          }}
        />
      </View>

      {sessions.map((sess) => (
        <BrandCard key={sess.id} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Laptop size={18} color={sess.isCurrent ? palette.primary : palette.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                {sess.userAgent || 'Vaultify Client'}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 2 }}>
                IP: {sess.ipAddress || 'Unknown'} • Expires {new Date(sess.expiresAt).toLocaleDateString()}
              </Text>
            </View>
            {sess.isCurrent ? (
              <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 11 }}>CURRENT</Text>
            ) : (
              <Pressable
                onPress={() => revokeSession(sess.id)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Revoke session from ${sess.userAgent || 'Vaultify Client'}`}
                style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <LogOut size={18} color={palette.danger} />
              </Pressable>
            )}
          </View>
        </BrandCard>
      ))}
    </ScreenShell>
  );
}

