import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Sparkles } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, StrengthBar, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { VaultItem, VaultItemType } from '../../src/types/vault';
import {
  VAULT_CATEGORIES,
  CARD_BRANDS,
  buildVaultItemCandidate,
} from '../../src/lib/vault/vaultData';
import { generateSecurePassword } from '../../src/lib/crypto/passwordGen';
import { evaluatePasswordStrength } from '../../src/lib/security/passwordHealth';

export default function VaultEditScreen() {
  const params = useLocalSearchParams<{ id?: string; type?: string }>();
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const saveItem = useAppStore((s) => s.saveItem);

  const existing = useMemo(() => items.find((i) => i.id === params.id), [items, params.id]);
  const initialType = (existing?.type || params.type || 'login') as VaultItemType;

  const [type, setType] = useState<VaultItemType>(initialType);
  const [title, setTitle] = useState(existing?.title || '');
  const [category, setCategory] = useState(existing?.category || 'General');
  const [username, setUsername] = useState(existing?.username || '');
  const [email, setEmail] = useState(existing?.email || '');
  const [password, setPassword] = useState(existing?.password || '');
  const [url, setUrl] = useState(existing?.url || '');
  const [notes, setNotes] = useState(existing?.notes || '');
  const [fullName, setFullName] = useState(existing?.fullName || '');
  const [phone, setPhone] = useState(existing?.phone || '');
  const [address, setAddress] = useState(existing?.address || '');
  const [city, setCity] = useState(existing?.city || '');
  const [stateRegion, setStateRegion] = useState(existing?.state || '');
  const [postalCode, setPostalCode] = useState(existing?.postalCode || '');
  const [country, setCountry] = useState(existing?.country || '');
  const [dateOfBirth, setDateOfBirth] = useState(existing?.dateOfBirth || '');
  const [cardholderName, setCardholderName] = useState(existing?.cardholderName || '');
  const [cardNumber, setCardNumber] = useState(existing?.cardNumber || '');
  const [cardExpirationMonth, setCardExpirationMonth] = useState(existing?.cardExpirationMonth || '01');
  const [cardExpirationYear, setCardExpirationYear] = useState(existing?.cardExpirationYear || '2029');
  const [cardCvv, setCardCvv] = useState(existing?.cardCvv || '');
  const [cardType, setCardType] = useState(existing?.cardType || 'Visa');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pwStrength = evaluatePasswordStrength(password);

  const handleSave = async () => {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const candidate: VaultItem = buildVaultItemCandidate(
        {
          type,
          title,
          category,
          username,
          email,
          password,
          url,
          notes,
          fullName,
          phone,
          address,
          city,
          state: stateRegion,
          postalCode,
          country,
          dateOfBirth,
          cardholderName,
          cardNumber,
          cardExpirationMonth,
          cardExpirationYear,
          cardCvv,
          cardType,
        },
        existing
      );
      await saveItem(candidate);
      router.back();
    } catch (err: any) {
      const msg =
        err?.issues?.[0]?.message || (err instanceof Error ? err.message : 'Invalid entry fields');
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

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
          {existing ? 'Edit Encrypted Item' : 'New Encrypted Item'}
        </Text>
      </View>

      {!existing ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {(['login', 'note', 'identity', 'card'] as VaultItemType[]).map((t) => {
            const active = type === t;
            return (
              <Pressable
                key={t}
                onPress={() => setType(t)}
                accessibilityRole="button"
                accessibilityLabel={`Select ${t} entry type`}
                accessibilityState={{ selected: active }}
                style={{
                  minHeight: 40,
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 99,
                  marginRight: 8,
                  backgroundColor: active ? palette.primary : palette.surface,
                  borderWidth: 1,
                  borderColor: active ? palette.primary : palette.cardBorder,
                }}
              >
                <Text style={{ color: active ? palette.onPrimary : palette.textMuted, fontWeight: '700', fontSize: 12 }}>
                  {t.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <BrandCard>
        <BrandInput
          label={type === 'login' ? 'Website / Service Name' : 'Item Title'}
          value={title}
          onChangeText={setTitle}
          placeholder={type === 'login' ? 'GitHub' : 'Personal Document'}
        />

        {type === 'login' ? (
          <>
            <BrandInput label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
            <BrandInput label="Email (optional)" value={email} onChangeText={setEmail} autoCapitalize="none" />
            <BrandInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              rightElement={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Generate strong random password"
                  hitSlop={10}
                  style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  onPress={() =>
                    setPassword(
                      generateSecurePassword({
                        length: 20,
                        uppercase: true,
                        lowercase: true,
                        numbers: true,
                        symbols: true,
                      })
                    )
                  }
                >
                  <Sparkles size={18} color={palette.primary} />
                </Pressable>
              }
            />
            {password ? <StrengthBar score={pwStrength.score} label={pwStrength.label} /> : null}
            <BrandInput
              label="Website URL (https://...)"
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              placeholder="https://github.com"
            />
          </>
        ) : null}

        {type === 'identity' ? (
          <>
            <BrandInput label="Full Name" value={fullName} onChangeText={setFullName} />
            <BrandInput label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            <BrandInput label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <BrandInput label="Street Address" value={address} onChangeText={setAddress} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <BrandInput label="City" value={city} onChangeText={setCity} />
              </View>
              <View style={{ flex: 1 }}>
                <BrandInput label="State / Region" value={stateRegion} onChangeText={setStateRegion} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <BrandInput label="Postal Code" value={postalCode} onChangeText={setPostalCode} />
              </View>
              <View style={{ flex: 1 }}>
                <BrandInput label="Country" value={country} onChangeText={setCountry} />
              </View>
            </View>
            <BrandInput
              label="Date of Birth"
              value={dateOfBirth}
              onChangeText={setDateOfBirth}
              placeholder="YYYY-MM-DD"
            />
          </>
        ) : null}

        {type === 'card' ? (
          <>
            <BrandInput label="Cardholder Name" value={cardholderName} onChangeText={setCardholderName} />
            <BrandInput label="Card Number" value={cardNumber} onChangeText={setCardNumber} keyboardType="number-pad" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <BrandInput label="Exp Month (MM)" value={cardExpirationMonth} onChangeText={setCardExpirationMonth} maxLength={2} keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <BrandInput label="Exp Year (YYYY)" value={cardExpirationYear} onChangeText={setCardExpirationYear} maxLength={4} keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <BrandInput label="CVV" value={cardCvv} onChangeText={setCardCvv} maxLength={4} keyboardType="number-pad" />
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {CARD_BRANDS.map((brand) => (
                <Pressable
                  key={brand}
                  onPress={() => setCardType(brand)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 99,
                    marginRight: 8,
                    backgroundColor: cardType === brand ? palette.primarySoft : palette.surfaceAlt,
                  }}
                >
                  <Text style={{ color: cardType === brand ? palette.primary : palette.textMuted, fontSize: 12, fontWeight: '700' }}>
                    {brand}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6 }}>
          Category
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          {VAULT_CATEGORIES.map((cat) => (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 99,
                marginRight: 8,
                backgroundColor: category === cat ? palette.primarySoft : palette.surfaceAlt,
              }}
            >
              <Text style={{ color: category === cat ? palette.primary : palette.textMuted, fontSize: 12, fontWeight: '700' }}>
                {cat}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <BrandInput
          label={type === 'note' ? 'Secure Note Content' : 'Notes (Encrypted)'}
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={type === 'note' ? 6 : 3}
          style={{ minHeight: type === 'note' ? 120 : 70, textAlignVertical: 'top' }}
        />

        {error ? <Text style={{ color: palette.danger, fontSize: 13, marginBottom: 12 }}>{error}</Text> : null}

        <BrandButton title="Encrypt & Save to Vault" loading={saving} onPress={handleSave} />
      </BrandCard>
    </ScreenShell>
  );
}

