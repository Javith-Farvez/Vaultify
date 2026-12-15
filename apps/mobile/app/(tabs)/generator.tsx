import React, { useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Copy, RefreshCw } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  ScreenHeader,
  StrengthBar,
  useThemePalette,
} from '../../src/components/ui';
import { generatePassphrase, generateSecurePassword } from '../../src/lib/crypto/passwordGen';
import { evaluatePasswordStrength } from '../../src/lib/security/passwordHealth';
import { copySensitiveWithAutoClear } from '../../src/hooks/useMobileSecurityLifecycle';

export default function GeneratorScreen() {
  const palette = useThemePalette();
  const [mode, setMode] = useState<'password' | 'passphrase'>('password');

  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

  const [wordCount, setWordCount] = useState(5);
  const [capitalize, setCapitalize] = useState(true);
  const [includeNumber, setIncludeNumber] = useState(true);

  const [generated, setGenerated] = useState(() =>
    generateSecurePassword({ length: 20, uppercase: true, lowercase: true, numbers: true, symbols: true })
  );

  const regenerate = () => {
    if (mode === 'password') {
      setGenerated(
        generateSecurePassword({
          length,
          uppercase,
          lowercase,
          numbers,
          symbols,
          excludeAmbiguous,
        })
      );
    } else {
      setGenerated(
        generatePassphrase({
          wordCount,
          capitalize,
          includeNumber,
          separator: '-',
        })
      );
    }
  };

  const strength = useMemo(() => evaluatePasswordStrength(generated), [generated]);

  return (
    <ScreenShell>
      <ScreenHeader
        title="Password Generator"
        subtitle="Cryptographically unbiased CSPRNG on device"
      />

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        {(['password', 'passphrase'] as const).map((m) => {
          const active = mode === m;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={m === 'password' ? 'Random Password mode' : 'Passphrase mode'}
              accessibilityState={{ selected: active }}
              onPress={() => {
                setMode(m);
                setGenerated(
                  m === 'password'
                    ? generateSecurePassword({ length, uppercase, lowercase, numbers, symbols, excludeAmbiguous })
                    : generatePassphrase({ wordCount, capitalize, includeNumber })
                );
              }}
              style={{
                flex: 1,
                minHeight: 48,
                justifyContent: 'center',
                paddingVertical: 10,
                borderRadius: 12,
                alignItems: 'center',
                backgroundColor: active ? palette.primary : palette.surface,
                borderWidth: 1,
                borderColor: active ? palette.primary : palette.cardBorder,
              }}
            >
              <Text style={{ color: active ? palette.onPrimary : palette.textMuted, fontWeight: '700' }}>
                {m === 'password' ? 'Random Password' : 'Passphrase'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BrandCard style={{ marginBottom: 16 }}>
        <Text
          selectable
          style={{
            color: palette.text,
            fontSize: 18,
            fontWeight: '700',
            lineHeight: 26,
            marginBottom: 10,
          }}
        >
          {generated}
        </Text>

        <StrengthBar score={strength.score} label={strength.label} />

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={{ flex: 1 }}>
            <BrandButton
              title="Regenerate"
              variant="secondary"
              onPress={regenerate}
              icon={<RefreshCw size={16} color={palette.text} />}
            />
          </View>
          <View style={{ flex: 1 }}>
            <BrandButton
              title="Copy (30s Clear)"
              onPress={() => copySensitiveWithAutoClear('Generated secret', generated)}
              icon={<Copy size={16} color={palette.onPrimary} />}
            />
          </View>
        </View>
      </BrandCard>

      <BrandCard>
        {mode === 'password' ? (
          <>
            <OptionStep
              label={`Length: ${length} characters`}
              minusLabel="Decrease password length"
              plusLabel="Increase password length"
              onMinus={() => setLength((v) => Math.max(8, v - 2))}
              onPlus={() => setLength((v) => Math.min(64, v + 2))}
            />
            <ToggleOption label="Uppercase (A-Z)" value={uppercase} onChange={setUppercase} />
            <ToggleOption label="Lowercase (a-z)" value={lowercase} onChange={setLowercase} />
            <ToggleOption label="Numbers (0-9)" value={numbers} onChange={setNumbers} />
            <ToggleOption label="Symbols (!@#$...)" value={symbols} onChange={setSymbols} />
            <ToggleOption label="Exclude Ambiguous (0,O,l,1)" value={excludeAmbiguous} onChange={setExcludeAmbiguous} />
          </>
        ) : (
          <>
            <OptionStep
              label={`Words: ${wordCount}`}
              minusLabel="Decrease word count"
              plusLabel="Increase word count"
              onMinus={() => setWordCount((v) => Math.max(4, v - 1))}
              onPlus={() => setWordCount((v) => Math.min(10, v + 1))}
            />
            <ToggleOption label="Capitalize Words" value={capitalize} onChange={setCapitalize} />
            <ToggleOption label="Include Number Suffix" value={includeNumber} onChange={setIncludeNumber} />
          </>
        )}
      </BrandCard>
    </ScreenShell>
  );
}

function OptionStep({
  label,
  minusLabel,
  plusLabel,
  onMinus,
  onPlus,
}: {
  label: string;
  minusLabel: string;
  plusLabel: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const palette = useThemePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14, flex: 1, marginRight: 8 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          onPress={onMinus}
          accessibilityRole="button"
          accessibilityLabel={minusLabel}
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: palette.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: palette.text, fontSize: 20, fontWeight: '800' }}>-</Text>
        </Pressable>
        <Pressable
          onPress={onPlus}
          accessibilityRole="button"
          accessibilityLabel={plusLabel}
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: palette.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: palette.text, fontSize: 20, fontWeight: '800' }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ToggleOption({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const palette = useThemePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}>
      <Text style={{ color: palette.text, fontSize: 14 }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: palette.primary }} />
    </View>
  );
}

