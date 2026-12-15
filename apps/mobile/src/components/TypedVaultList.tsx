import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Plus, Search, Star } from 'lucide-react-native';
import { VaultItemType } from '../types/vault';
import { useAppStore } from '../store/useAppStore';
import { filterVaultItems } from '../lib/vault/vaultData';
import { BrandButton, BrandCard, VaultItemRow, useThemePalette } from './ui';
import { ScreenShell } from './ScreenShell';

export function TypedVaultList({
  itemType,
  title,
  subtitle,
  emptyLabel,
  showBack = false,
}: {
  itemType: VaultItemType | 'all';
  title: string;
  subtitle: string;
  emptyLabel: string;
  showBack?: boolean;
}) {
  const palette = useThemePalette();
  const router = useRouter();
  const items = useAppStore((s) => s.items);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const filtered = useMemo(
    () =>
      filterVaultItems(items, {
        type: itemType,
        favoritesOnly,
        query,
      }),
    [items, itemType, favoritesOnly, query]
  );

  const targetCreateType = itemType === 'all' ? 'login' : itemType;

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        {showBack ? (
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
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '800' }}>{title}</Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>{subtitle}</Text>
        </View>
        <Pressable
          onPress={() => router.push(`/vault/edit?type=${targetCreateType}`)}
          accessibilityRole="button"
          accessibilityLabel={`Add new ${targetCreateType}`}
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

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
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
            accessibilityLabel={`Search ${title}`}
            placeholder="Search decrypted vault..."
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

      {filtered.length === 0 ? (
        <BrandCard style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
            {emptyLabel}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 6, textAlign: 'center' }}>
            {query ? 'Try a different search term.' : 'Create your first encrypted entry locally.'}
          </Text>
          <View style={{ marginTop: 14, width: '100%' }}>
            <BrandButton
              title="Add New Entry"
              onPress={() => router.push(`/vault/edit?type=${targetCreateType}`)}
            />
          </View>
        </BrandCard>
      ) : (
        filtered.map((item) => (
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

