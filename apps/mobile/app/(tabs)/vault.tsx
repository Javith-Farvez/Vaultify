import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus, Search, Star } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, VaultItemRow, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { VAULT_CATEGORIES, filterVaultItems } from '../../src/lib/vault/vaultData';
import { VaultItemType } from '../../src/types/vault';

const TYPE_FILTERS: Array<{ key: VaultItemType | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'login', label: 'Passwords' },
  { key: 'note', label: 'Notes' },
  { key: 'identity', label: 'Identities' },
  { key: 'card', label: 'Cards' },
];

export default function VaultTabScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);

  const [typeFilter, setTypeFilter] = useState<VaultItemType | 'all'>('login');
  const [category, setCategory] = useState<string>('All');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () =>
      filterVaultItems(items, {
        type: typeFilter,
        category,
        favoritesOnly,
        query,
      }),
    [items, typeFilter, category, favoritesOnly, query]
  );

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View>
          <Text style={{ color: palette.text, fontSize: 24, fontWeight: '800' }}>Password Vault</Text>
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>
            {filtered.length} matching encrypted items
          </Text>
        </View>
        <Pressable
          onPress={() => router.push(`/vault/edit?type=${typeFilter === 'all' ? 'login' : typeFilter}`)}
          accessibilityRole="button"
          accessibilityLabel="Add new encrypted item"
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: palette.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Plus size={22} color={palette.onPrimary} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: palette.surface,
            borderColor: palette.cardBorder,
            borderWidth: 1,
            borderRadius: 12,
            paddingHorizontal: 12,
          }}
        >
          <Search size={16} color={palette.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Search vault entries"
            placeholder="Search titles, usernames, URLs..."
            placeholderTextColor={palette.textSubtle}
            style={{ flex: 1, color: palette.text, paddingVertical: 10, fontSize: 14 }}
          />
        </View>
        <Pressable
          onPress={() => setFavoritesOnly((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel="Toggle favorites filter"
          accessibilityState={{ selected: favoritesOnly }}
          style={{
            minWidth: 48,
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: favoritesOnly ? palette.warning : palette.cardBorder,
            backgroundColor: favoritesOnly ? palette.warningSoft : palette.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Star
            size={18}
            color={favoritesOnly ? palette.warning : palette.textMuted}
            fill={favoritesOnly ? palette.warning : 'transparent'}
          />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
        {TYPE_FILTERS.map((f) => {
          const active = typeFilter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => setTypeFilter(f.key)}
              accessibilityRole="button"
              accessibilityLabel={`Filter by ${f.label}`}
              accessibilityState={{ selected: active }}
              style={{
                minHeight: 40,
                justifyContent: 'center',
                paddingHorizontal: 13,
                paddingVertical: 7,
                borderRadius: 99,
                marginRight: 8,
                backgroundColor: active ? palette.primary : palette.surface,
                borderWidth: 1,
                borderColor: active ? palette.primary : palette.cardBorder,
              }}
            >
              <Text style={{ color: active ? palette.onPrimary : palette.textMuted, fontWeight: '700', fontSize: 12 }}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        {['All', ...VAULT_CATEGORIES].map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              accessibilityRole="button"
              accessibilityLabel={`Filter by category ${cat}`}
              accessibilityState={{ selected: active }}
              style={{
                minHeight: 38,
                justifyContent: 'center',
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 99,
                marginRight: 8,
                backgroundColor: active ? palette.accentVioletSoft : palette.surfaceAlt,
                borderWidth: 1,
                borderColor: active ? palette.accentViolet : 'transparent',
              }}
            >
              <Text
                style={{
                  color: active ? palette.accentViolet : palette.textMuted,
                  fontWeight: '600',
                  fontSize: 11,
                }}
              >
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {filtered.length === 0 ? (
        <BrandCard style={{ alignItems: 'center', paddingVertical: 26 }}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>No Matching Items</Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 6, marginBottom: 14 }}>
            Create a credential or adjust your filters.
          </Text>
          <BrandButton
            title="Create New Credential"
            onPress={() => router.push('/vault/edit?type=login')}
          />
        </BrandCard>
      ) : (
        filtered.map((item) => (
          <VaultItemRow key={item.id} item={item} onPress={() => router.push(`/vault/${item.id}`)} />
        ))
      )}
    </ScreenShell>
  );
}

