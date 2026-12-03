import React, { useState } from 'react';
import { X, Copy, RefreshCw, Sparkles, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/Card';
import { generateSecurePassword, generatePassphrase, estimateSecretStrength } from '../../lib/crypto';
import { copyToClipboardWithAutoClear } from '../../utils/clipboard';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelectPassword?: (password: string) => void;
}

export const PasswordGeneratorModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSelectPassword,
}) => {
  const [mode, setMode] = useState<'password' | 'passphrase'>('password');
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);
  const [wordCount, setWordCount] = useState(5);
  const [password, setPassword] = useState(() =>
    generateSecurePassword({ length: 20 })
  );

  if (!isOpen) return null;

  const regenerate = (
    nextMode: 'password' | 'passphrase' = mode,
    opts = { length, uppercase, lowercase, numbers, symbols, excludeAmbiguous, wordCount }
  ) => {
    if (nextMode === 'passphrase') {
      setPassword(generatePassphrase({ wordCount: opts.wordCount, capitalize: true, includeNumber: true }));
      return;
    }
    const anyOn = opts.uppercase || opts.lowercase || opts.numbers || opts.symbols;
    setPassword(
      generateSecurePassword({
        length: opts.length,
        includeUppercase: opts.uppercase,
        includeLowercase: anyOn ? opts.lowercase : true,
        includeNumbers: opts.numbers,
        includeSymbols: opts.symbols,
        excludeAmbiguous: opts.excludeAmbiguous,
      })
    );
  };

  const strength = estimateSecretStrength(password, mode, {
    uppercase,
    lowercase,
    numbers,
    symbols,
    excludeAmbiguous,
    wordCount,
    includeNumber: true,
  });

  const handleCopy = async () => {
    await copyToClipboardWithAutoClear(password, mode === 'passphrase' ? 'Passphrase' : 'Password');
  };

  const handleApply = () => {
    onSelectPassword?.(password);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-brand-bg/85 backdrop-blur-sm flex items-center justify-center p-4">
      <Card variant="glow" className="max-w-md w-full border-brand-accent/30">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-accent" />
            CSPRNG Generator
          </CardTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close generator"
            className="text-brand-muted hover:text-brand-text p-1 rounded-lg focus:outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </CardHeader>

        <CardContent className="space-y-4 pt-3">
          <div className="flex rounded-lg bg-brand-surface border border-brand-border p-1 text-xs">
            {(['password', 'passphrase'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  regenerate(m);
                }}
                className={`flex-1 py-1 rounded-md font-semibold capitalize transition-colors ${
                  mode === m ? 'bg-brand-accent text-brand-bg' : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-brand-surface border border-brand-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm text-brand-accent break-all select-all font-semibold">
                {password}
              </span>
              <div className="flex gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => regenerate()}
                  className="p-1.5 rounded-lg bg-brand-card hover:bg-brand-border/50 text-brand-muted hover:text-brand-text transition-colors"
                  title="Regenerate"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-1.5 rounded-lg bg-brand-accent/15 hover:bg-brand-accent/25 text-brand-accent transition-colors"
                  title="Copy with 30s auto-clear"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex justify-between text-[11px] text-brand-muted">
              <span className={strength.textClass}>
                {strength.label} · {strength.entropyBits} bits
              </span>
              <span>{strength.crackTimeOffline}</span>
            </div>
          </div>

          {mode === 'password' ? (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-brand-muted font-semibold">Length:</span>
                  <span className="text-brand-accent font-mono font-bold">{length} chars</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={64}
                  value={length}
                  onChange={(e) => {
                    const nextLen = Number(e.target.value);
                    setLength(nextLen);
                    regenerate('password', { length: nextLen, uppercase, lowercase, numbers, symbols, excludeAmbiguous, wordCount });
                  }}
                  className="w-full accent-[#43D17D] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-brand-muted">
                <label className="flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uppercase}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setUppercase(v);
                      regenerate('password', { length, uppercase: v, lowercase, numbers, symbols, excludeAmbiguous, wordCount });
                    }}
                    className="accent-[#43D17D] rounded"
                  />
                  <span>Uppercase (A-Z)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowercase}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setLowercase(v);
                      regenerate('password', { length, uppercase, lowercase: v, numbers, symbols, excludeAmbiguous, wordCount });
                    }}
                    className="accent-[#43D17D] rounded"
                  />
                  <span>Lowercase (a-z)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={numbers}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setNumbers(v);
                      regenerate('password', { length, uppercase, lowercase, numbers: v, symbols, excludeAmbiguous, wordCount });
                    }}
                    className="accent-[#43D17D] rounded"
                  />
                  <span>Numbers (0-9)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={symbols}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setSymbols(v);
                      regenerate('password', { length, uppercase, lowercase, numbers, symbols: v, excludeAmbiguous, wordCount });
                    }}
                    className="accent-[#43D17D] rounded"
                  />
                  <span>Symbols (!@#$)</span>
                </label>

                <label className="col-span-2 flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={excludeAmbiguous}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setExcludeAmbiguous(v);
                      regenerate('password', { length, uppercase, lowercase, numbers, symbols, excludeAmbiguous: v, wordCount });
                    }}
                    className="accent-[#43D17D] rounded"
                  />
                  <span>Exclude Ambiguous (0, O, l, I)</span>
                </label>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-brand-muted font-semibold">Words:</span>
                <span className="text-brand-accent font-mono font-bold">{wordCount} words</span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                value={wordCount}
                onChange={(e) => {
                  const wc = Number(e.target.value);
                  setWordCount(wc);
                  regenerate('passphrase', { length, uppercase, lowercase, numbers, symbols, excludeAmbiguous, wordCount: wc });
                }}
                className="w-full accent-[#43D17D] cursor-pointer"
              />
            </div>
          )}
        </CardContent>

        <CardFooter className="flex justify-between gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={handleCopy} leftIcon={<Copy className="w-3.5 h-3.5" />}>
              Copy
            </Button>
            {onSelectPassword && (
              <Button variant="primary" size="sm" onClick={handleApply} leftIcon={<Check className="w-3.5 h-3.5" />}>
                Use Password
              </Button>
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  );
};
