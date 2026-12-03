import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, Copy, Check, Zap, Shield, CheckCircle2, Circle } from 'lucide-react';
import { generateSecurePassword } from '../lib/crypto/random';
import {
  generatePassphrase,
  estimateSecretStrength,
  PassphraseOptions,
} from '../lib/crypto/passphrase';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';

interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

const toCryptoOpts = (opts: PasswordOptions) => ({
  length: opts.length,
  includeUppercase: opts.uppercase,
  includeLowercase: opts.lowercase,
  includeNumbers: opts.numbers,
  includeSymbols: opts.symbols,
  excludeAmbiguous: opts.excludeAmbiguous,
});

export const GeneratorPage: React.FC = () => {
  const [mode, setMode] = useState<'password' | 'passphrase'>('password');

  const [options, setOptions] = useState<PasswordOptions>({
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: false,
  });

  const [phraseOpts, setPhraseOpts] = useState<Required<PassphraseOptions>>({
    wordCount: 5,
    separator: '-',
    capitalize: true,
    includeNumber: true,
  });

  const [secret, setSecret] = useState(() =>
    generateSecurePassword({
      length: 20,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
      excludeAmbiguous: false,
    })
  );
  const [history, setHistory] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const generateWithMode = useCallback(
    (
      nextMode: 'password' | 'passphrase' = mode,
      pwOpts: PasswordOptions = options,
      ppOpts: Required<PassphraseOptions> = phraseOpts
    ) => {
      const nextVal =
        nextMode === 'passphrase'
          ? generatePassphrase(ppOpts)
          : generateSecurePassword(
              toCryptoOpts(
                pwOpts.uppercase || pwOpts.lowercase || pwOpts.numbers || pwOpts.symbols
                  ? pwOpts
                  : { ...pwOpts, lowercase: true }
              )
            );
      setHistory((prev) => [secret, ...prev].slice(0, 5));
      setSecret(nextVal);
      setCopied(false);
    },
    [mode, options, phraseOpts, secret]
  );

  const copy = async (val: string = secret) => {
    const ok = await copyToClipboardWithAutoClear(val, mode === 'passphrase' ? 'Passphrase' : 'Password', 30);
    if (ok && val === secret) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const strength = estimateSecretStrength(secret, mode, {
    ...options,
    wordCount: phraseOpts.wordCount,
    includeNumber: phraseOpts.includeNumber,
  });

  const setOpt = (key: keyof PasswordOptions, value: boolean | number) => {
    const next = { ...options, [key]: value };
    setOptions(next);
    generateWithMode('password', next, phraseOpts);
  };

  const setPhraseOpt = <K extends keyof Required<PassphraseOptions>>(
    key: K,
    value: Required<PassphraseOptions>[K]
  ) => {
    const next = { ...phraseOpts, [key]: value };
    setPhraseOpts(next);
    generateWithMode('passphrase', options, next);
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text">Password Generator</h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Unbiased Web Crypto CSPRNG passwords and passphrases
          </p>
        </div>
        <div className="flex rounded-xl bg-brand-card border border-brand-border p-1 text-xs">
          {(['password', 'passphrase'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                generateWithMode(m, options, phraseOpts);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold capitalize transition-colors ${
                mode === m
                  ? 'bg-brand-accent text-brand-bg'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Secret Display */}
      <motion.div
        key={secret}
        initial={{ opacity: 0.6, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0 font-mono text-sm sm:text-base text-brand-text break-all leading-relaxed select-all">
            {secret}
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <button
              onClick={() => copy()}
              className={`p-2 rounded-xl border transition-all ${
                copied
                  ? 'bg-brand-accent/15 border-brand-accent/30 text-brand-accent'
                  : 'bg-brand-surface border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent'
              }`}
              title="Copy (30s best-effort auto-clear)"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              onClick={() => generateWithMode()}
              className="p-2 rounded-xl bg-brand-surface border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent transition-all"
              title="Regenerate"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Transparent Strength Breakdown */}
        <div className="space-y-2 pt-2 border-t border-brand-border">
          <div className="flex justify-between text-xs">
            <span className="text-brand-muted">Estimated Entropy &amp; Resistance</span>
            <span className={`font-semibold ${strength.textClass}`}>
              {strength.label} · {strength.entropyBits} bits
            </span>
          </div>
          <div className="h-1.5 w-full bg-brand-border rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: strength.widthPercent }}
              transition={{ duration: 0.35 }}
              className={`h-full rounded-full ${strength.colorClass}`}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-[11px] text-brand-muted">
            <span>Pool: {strength.poolDescription}</span>
            <span>Offline GPU estimate: {strength.crackTimeOffline}</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-1.5 pt-1">
            {strength.criteria.map((c) => (
              <div key={c.label} className="flex items-center gap-1.5 text-[11px] text-brand-muted">
                {c.met ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-accent shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-brand-border shrink-0" />
                )}
                <span className={c.met ? 'text-brand-text' : 'text-brand-muted'}>{c.label}</span>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Options */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-5">
        <h3 className="text-sm font-semibold text-brand-text">
          {mode === 'password' ? 'Password Options' : 'Passphrase Options (512-word list)'}
        </h3>

        {mode === 'password' ? (
          <>
            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-brand-muted">Length</span>
                <span className="text-brand-accent font-semibold font-mono">{options.length}</span>
              </div>
              <input
                type="range"
                min={8}
                max={128}
                value={options.length}
                onChange={(e) => setOpt('length', Number(e.target.value))}
                className="w-full accent-[#43D17D] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-brand-muted mt-1">
                <span>8</span>
                <span>128</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['uppercase', 'Uppercase (A-Z)'],
                  ['lowercase', 'Lowercase (a-z)'],
                  ['numbers', 'Numbers (0-9)'],
                  ['symbols', 'Symbols (!@#$)'],
                  ['excludeAmbiguous', 'Exclude Ambiguous (0,O,l,I)'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface border border-brand-border cursor-pointer hover:border-brand-accent/40 transition-all col-span-1 last:col-span-2"
                >
                  <input
                    type="checkbox"
                    checked={options[key]}
                    onChange={(e) => setOpt(key, e.target.checked)}
                    className="w-4 h-4 accent-[#43D17D] rounded"
                  />
                  <span className="text-xs text-brand-muted">{label}</span>
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-brand-muted">Word Count</span>
                <span className="text-brand-accent font-semibold font-mono">
                  {phraseOpts.wordCount} words
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                value={phraseOpts.wordCount}
                onChange={(e) => setPhraseOpt('wordCount', Number(e.target.value))}
                className="w-full accent-[#43D17D] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-brand-muted mt-1">
                <span>3</span>
                <span>10</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 flex items-center justify-between p-3 rounded-xl bg-brand-surface border border-brand-border">
                <span className="text-xs text-brand-muted">Separator</span>
                <div className="flex gap-1.5">
                  {(
                    [
                      { label: 'Hyphen (-)', val: '-' },
                      { label: 'Dot (.)', val: '.' },
                      { label: 'Underscore (_)', val: '_' },
                      { label: 'Space', val: ' ' },
                    ] as const
                  ).map((sep) => (
                    <button
                      key={sep.val}
                      type="button"
                      onClick={() => setPhraseOpt('separator', sep.val)}
                      className={`px-2 py-1 rounded text-[11px] font-mono ${
                        phraseOpts.separator === sep.val
                          ? 'bg-brand-accent text-brand-bg font-semibold'
                          : 'bg-brand-card border border-brand-border text-brand-muted'
                      }`}
                    >
                      {sep.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface border border-brand-border cursor-pointer hover:border-brand-accent/40">
                <input
                  type="checkbox"
                  checked={phraseOpts.capitalize}
                  onChange={(e) => setPhraseOpt('capitalize', e.target.checked)}
                  className="w-4 h-4 accent-[#43D17D] rounded"
                />
                <span className="text-xs text-brand-muted">Capitalize Words</span>
              </label>

              <label className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface border border-brand-border cursor-pointer hover:border-brand-accent/40">
                <input
                  type="checkbox"
                  checked={phraseOpts.includeNumber}
                  onChange={(e) => setPhraseOpt('includeNumber', e.target.checked)}
                  className="w-4 h-4 accent-[#43D17D] rounded"
                />
                <span className="text-xs text-brand-muted">Append Number</span>
              </label>
            </div>
          </>
        )}

        <button
          onClick={() => generateWithMode()}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight transition-all shadow-glow-brand"
        >
          <Zap className="w-4 h-4" />
          Generate New {mode === 'passphrase' ? 'Passphrase' : 'Password'}
        </button>
      </div>

      {/* History */}
      {history.length > 0 && (
        <div className="p-5 rounded-2xl bg-brand-card border border-brand-border">
          <h3 className="text-sm font-semibold text-brand-text mb-3">Recent Passwords</h3>
          <div className="space-y-2">
            {history.map((pw, i) => (
              <div
                key={i}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-brand-surface border border-brand-border group"
              >
                <span className="flex-1 font-mono text-xs text-brand-muted truncate">{pw}</span>
                <button
                  onClick={() => copy(pw)}
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-brand-muted hover:text-brand-accent transition-all"
                  title="Copy with 30s auto-clear"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-brand-muted mt-3 flex items-center gap-1">
            <Shield className="w-3 h-3 text-brand-accent" />
            History stays in volatile memory only and clears automatically on lock.
          </p>
        </div>
      )}
    </div>
  );
};
