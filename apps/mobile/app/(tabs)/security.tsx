import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertTriangle, ChevronRight, GlobeLock, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, ScreenHeader, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { analyzeVaultHealth } from '../../src/lib/security/passwordHealth';

export default function SecurityCenterScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const securityEvents = useAppStore((s) => s.securityEvents);
  const breachSummary = useAppStore((s) => s.breachSummary);
  const fetchSecurityEvents = useAppStore((s) => s.fetchSecurityEvents);
  const runBreachCheck = useAppStore((s) => s.runBreachCheck);

  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    fetchSecurityEvents().catch(() => {});
  }, [fetchSecurityEvents]);

  const report = useMemo(() => analyzeVaultHealth(items), [items]);

  const handleBreachScan = async () => {
    setScanning(true);
    try {
      await runBreachCheck();
    } finally {
      setScanning(false);
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Security Center"
        subtitle="On-device password health + privacy-preserving k-Anonymity check"
      />

      <BrandCard style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 16,
              backgroundColor: report.overallScore >= 80 ? palette.primarySoft : palette.warningSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldCheck size={28} color={report.overallScore >= 80 ? palette.primary : palette.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontSize: 20, fontWeight: '900' }}>
              Vault Score: {report.overallScore}/100
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
              {report.totalLogins} logins checked locally • {report.issues.length} findings
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          <Stat label="Weak" value={report.weakCount} color={palette.danger} />
          <Stat label="Reused" value={report.reusedCount} color={palette.warning} />
          <Stat label=">90d Old" value={report.oldCount} color={palette.accentViolet} />
          <Stat label="No URL" value={report.missingUrlCount} color={palette.textMuted} />
        </View>
      </BrandCard>

      <BrandCard style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <GlobeLock size={18} color={palette.accentViolet} />
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
            HIBP Breach Exposure Check
          </Text>
        </View>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
          Sends only the first 5 SHA-1 hex characters per password (k-Anonymity). Unchecked entries
          are reported transparently if offline or rate-limited.
        </Text>
        <BrandButton
          title={scanning ? 'Scanning Range Prefixes...' : 'Run k-Anonymity Breach Scan'}
          variant="secondary"
          loading={scanning}
          onPress={handleBreachScan}
        />

        {breachSummary ? (
          <View style={{ marginTop: 12 }}>
            <Text style={{ color: palette.text, fontSize: 13, fontWeight: '700' }}>
              Checked: {breachSummary.checkedCount} • Unchecked: {breachSummary.uncheckedCount} •
              Breached: {breachSummary.breachedItems.length}
            </Text>
            {breachSummary.breachedItems.map((b) => (
              <Pressable
                key={b.itemId}
                onPress={() => router.push(`/vault/${b.itemId}`)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 8,
                  padding: 10,
                  borderRadius: 10,
                  backgroundColor: palette.dangerSoft,
                }}
              >
                <ShieldAlert size={16} color={palette.danger} />
                <Text style={{ color: palette.danger, fontSize: 12, flex: 1 }}>
                  {b.title}: seen {b.count.toLocaleString()} times in public leaks
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </BrandCard>

      <Pressable
        onPress={() => router.push('/security/sessions')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: palette.surface,
          borderColor: palette.cardBorder,
          borderWidth: 1,
          borderRadius: 14,
          padding: 15,
          marginBottom: 14,
        }}
      >
        <View>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
            Manage Active Sessions
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
            Inspect logged-in devices and revoke tokens
          </Text>
        </View>
        <ChevronRight size={18} color={palette.textMuted} />
      </Pressable>

      {report.issues.length > 0 ? (
        <BrandCard style={{ marginBottom: 14 }}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 10 }}>
            Password Health Findings
          </Text>
          {report.issues.slice(0, 8).map((iss, idx) => (
            <Pressable
              key={`${iss.itemId}-${iss.issue}-${idx}`}
              onPress={() => router.push(`/vault/${iss.itemId}`)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 8,
                borderTopWidth: idx === 0 ? 0 : 1,
                borderTopColor: palette.cardBorder,
              }}
            >
              <AlertTriangle
                size={15}
                color={iss.severity === 'high' ? palette.danger : palette.warning}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>{iss.title}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>{iss.detail}</Text>
              </View>
              <ChevronRight size={14} color={palette.textSubtle} />
            </Pressable>
          ))}
        </BrandCard>
      ) : null}

      <BrandCard>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 10 }}>
          Recent Account Security Events
        </Text>
        {securityEvents.length === 0 ? (
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>No recent server audit events loaded.</Text>
        ) : (
          securityEvents.slice(0, 8).map((ev) => (
            <View
              key={ev.id}
              style={{
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderBottomColor: palette.cardBorder,
              }}
            >
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>{ev.eventType}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                {new Date(ev.timestamp).toLocaleString()}
              </Text>
            </View>
          ))
        )}
      </BrandCard>
    </ScreenShell>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  const palette = useThemePalette();
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color, fontSize: 18, fontWeight: '900' }}>{value}</Text>
      <Text style={{ color: palette.textMuted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

