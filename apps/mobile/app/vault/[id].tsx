import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Copy, Edit3, Eye, EyeOff, Star, Trash2 } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { copySensitiveWithAutoClear } from '../../src/hooks/useMobileSecurityLifecycle';
import { evaluatePasswordStrength } from '../../src/lib/security/passwordHealth';
import { maskSecret } from '../../src/lib/vault/vaultData';

export default function VaultItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const saveItem = useAppStore((s) => s.saveItem);
  const deleteItem = useAppStore((s) => s.deleteItem);

  const item = items.find((i) => i.id === id);
  const [revealSecret, setRevealSecret] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!item) {
    return (
      <ScreenShell>
        <BrandCard>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>
            Vault item not found
          </Text>
          <View style={{ marginTop: 14 }}>
            <BrandButton title="Back to Vault" onPress={() => router.back()} />
          </View>
        </BrandCard>
      </ScreenShell>
    );
  }

  const strength = item.password ? evaluatePasswordStrength(item.password) : null;

  const confirmDelete = () => {
    Alert.alert('Delete Encrypted Record?', `Permanently remove "${item.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteItem(item.id);
            router.back();
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  const renderField = (
    label: string,
    value?: string,
    options?: { secret?: boolean; tail?: number; copyable?: boolean }
  ) => {
    if (!value) return null;
    const shown = options?.secret && !revealSecret ? maskSecret(value, options.tail || 0) : value;
    return (
      <View
        style={{
          paddingVertical: 11,
          borderBottomWidth: 1,
          borderBottomColor: palette.cardBorder,
        }}
      >
        <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, gap: 8 }}>
          <Text style={{ color: palette.text, fontSize: 15, flex: 1 }}>{shown}</Text>
          {options?.secret ? (
            <Pressable
              onPress={() => setRevealSecret((v) => !v)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={revealSecret ? `Hide ${label}` : `Reveal ${label}`}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              {revealSecret ? (
                <EyeOff size={18} color={palette.textMuted} />
              ) : (
                <Eye size={18} color={palette.textMuted} />
              )}
            </Pressable>
          ) : null}
          {options?.copyable ? (
            <Pressable
              onPress={() => copySensitiveWithAutoClear(label, value)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Copy ${label}`}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Copy size={18} color={palette.primary} />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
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

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => saveItem({ ...item, favorite: !item.favorite })}
            accessibilityRole="button"
            accessibilityLabel={item.favorite ? 'Remove from favorites' : 'Mark as favorite'}
            accessibilityState={{ selected: Boolean(item.favorite) }}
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
            <Star
              size={20}
              color={item.favorite ? palette.warning : palette.textMuted}
              fill={item.favorite ? palette.warning : 'transparent'}
            />
          </Pressable>
          <Pressable
            onPress={() => router.push(`/vault/edit?id=${item.id}&type=${item.type}`)}
            accessibilityRole="button"
            accessibilityLabel="Edit encrypted item"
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
            <Edit3 size={20} color={palette.primary} />
          </Pressable>
        </View>
      </View>

      <Text style={{ color: palette.text, fontSize: 24, fontWeight: '900' }}>{item.title}</Text>
      <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 4, marginBottom: 16 }}>
        {item.type.toUpperCase()} • {item.category || 'General'}
      </Text>

      <BrandCard style={{ marginBottom: 16 }}>
        {renderField('Username', item.username, { copyable: true })}
        {renderField('Email', item.email, { copyable: true })}
        {renderField('Password', item.password, { secret: true, copyable: true })}
        {renderField('Website URL', item.url, { copyable: true })}
        {renderField('Full Name', item.fullName, { copyable: true })}
        {renderField('Phone', item.phone, { copyable: true })}
        {renderField('Address', item.address, { copyable: true })}
        {renderField('City', item.city)}
        {renderField('State / Region', item.state)}
        {renderField('Postal Code', item.postalCode)}
        {renderField('Country', item.country)}
        {renderField('Date of Birth', item.dateOfBirth)}
        {renderField('Cardholder', item.cardholderName, { copyable: true })}
        {renderField('Card Number', item.cardNumber, { secret: true, tail: 4, copyable: true })}
        {renderField('Expiration', item.cardExpiry)}
        {renderField('Security Code (CVV)', item.cardCvv, { secret: true, copyable: true })}
        {renderField('Notes', item.notes, { copyable: true })}

        {strength ? (
          <View style={{ paddingTop: 10 }}>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
              Password Health: <Text style={{ color: palette.primary, fontWeight: '700' }}>{strength.label} ({strength.score}/100)</Text>
            </Text>
          </View>
        ) : null}
      </BrandCard>

      <BrandButton
        title="Delete Entry"
        variant="danger"
        loading={deleting}
        icon={<Trash2 size={16} color={palette.danger} />}
        onPress={confirmDelete}
      />
    </ScreenShell>
  );
}

