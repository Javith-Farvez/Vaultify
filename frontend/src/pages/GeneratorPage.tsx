import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, Copy, Check, Zap, Shield } from 'lucide-react';
import { generateSecurePassword } from '../lib/crypto/random';
import { toast } from '../store/useToastStore';

const calcEntropy = (password: string, opts: GeneratorOptions): number => {
  let charset = 0;
  if (opts.uppercase) charset += 26;
  if (opts.lowercase) charset += 26;
  if (opts.numbers) charset += 10;
  if (opts.symbols) charset += 32;
  if (charset === 0) return 0;
  return Math.floor(password.length * Math.log2(charset));
};

const getStrengthInfo = (entropy: number) => {
  if (entropy < 40) return { label: 'Very Weak', color: 'bg-red-500',       text: 'text-red-400',       width: '15%' };
  if (entropy < 55) return { label: 'Weak',      color: 'bg-amber-500',      text: 'text-amber-400',      width: '30%' };
  if (entropy < 70) return { label: 'Good',       color: 'bg-yellow-400',     text: 'text-yellow-400',     width: '55%' };
  if (entropy < 90) return { label: 'Strong',     color: 'bg-brand-accent',   text: 'text-brand-accent',   width: '75%' };
  return               { label: 'Very Strong', color: 'bg-brand-accent',   text: 'text-brand-accent',   width: '100%' };
};

interface GeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

const toCryptoOpts = (opts: GeneratorOptions) => ({
  length: opts.length,
  includeUppercase: opts.uppercase,
  includeLowercase: opts.lowercase,
  includeNumbers: opts.numbers,
  includeSymbols: opts.symbols,
  excludeAmbiguous: opts.excludeAmbiguous,
});

export const GeneratorPage: React.FC = () => {
  const [options, setOptions] = useState<GeneratorOptions>({
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: false,
  });
  const [password, setPassword] = useState(() =>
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

  const generate = useCallback(() => {
    const hasCharSet = options.uppercase || options.lowercase || options.numbers || options.symbols;
    const opts = hasCharSet ? options : { ...options, lowercase: true };
    const newPw = generateSecurePassword(toCryptoOpts(opts));
    setHistory((prev) => [password, ...prev].slice(0, 5));
    setPassword(newPw);
    setCopied(false);
  }, [options, password]);

  const copy = async (pw: string = password) => {
    try {
      await navigator.clipboard.writeText(pw);
      if (pw === password) setCopied(true);
      toast.success('Copied', 'Password copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy Failed', 'Clipboard access denied.');
    }
  };

  const entropy = calcEntropy(password, options);
  const strength = getStrengthInfo(entropy);

  const setOpt = (key: keyof GeneratorOptions, value: boolean | number) =>
    setOptions((o) => ({ ...o, [key]: value }));

  return (
    <div className="max-w-xl mx-auto space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-display font-bold text-brand-text">Password Generator</h1>
        <p className="text-sm text-brand-muted mt-0.5">Cryptographically secure passwords using CSPRNG</p>
      </div>

      {/* Password Display */}
      <motion.div
        key={password}
        initial={{ opacity: 0.5, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        className="p-5 rounded-2xl bg-brand-card border border-brand-border"
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1 min-w-0 font-mono text-sm sm:text-base text-brand-text break-all leading-relaxed">
            {password}
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <button
              onClick={() => copy()}
              className={`p-2 rounded-xl border transition-all ${
                copied
                  ? 'bg-brand-accent/15 border-brand-accent/30 text-brand-accent'
                  : 'bg-brand-surface border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent'
              }`}
              title="Copy"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              onClick={generate}
              className="p-2 rounded-xl bg-brand-surface border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent transition-all"
              title="Regenerate"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strength bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-brand-muted">Password Strength</span>
            <span className={strength.text}>{strength.label} · {entropy} bits</span>
          </div>
          <div className="h-1.5 w-full bg-brand-border rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: strength.width }}
              transition={{ duration: 0.4 }}
              className={`h-full rounded-full ${strength.color}`}
            />
          </div>
        </div>
      </motion.div>

      {/* Options */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-5">
        <h3 className="text-sm font-semibold text-brand-text">Options</h3>

        {/* Length slider */}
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
            <span>8</span><span>128</span>
          </div>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-2 gap-3">
          {([
            ['uppercase', 'Uppercase (A-Z)'],
            ['lowercase', 'Lowercase (a-z)'],
            ['numbers', 'Numbers (0-9)'],
            ['symbols', 'Symbols (!@#$)'],
            ['excludeAmbiguous', 'Exclude Ambiguous (0,O,l,I)'],
          ] as const).map(([key, label]) => (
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

        {/* Generate button */}
        <button
          onClick={generate}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight transition-all shadow-glow-brand"
        >
          <Zap className="w-4 h-4" />
          Generate New Password
        </button>
      </div>

      {/* History */}
      {history.length > 0 && (
        <div className="p-5 rounded-2xl bg-brand-card border border-brand-border">
          <h3 className="text-sm font-semibold text-brand-text mb-3">Recent Passwords</h3>
          <div className="space-y-2">
            {history.map((pw, i) => (
              <div key={i} className="flex items-center gap-2 p-2.5 rounded-xl bg-brand-surface border border-brand-border group">
                <span className="flex-1 font-mono text-xs text-brand-muted truncate">{pw}</span>
                <button
                  onClick={() => copy(pw)}
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-brand-muted hover:text-brand-accent transition-all"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-brand-muted mt-3 flex items-center gap-1">
            <Shield className="w-3 h-3" />
            History is in-memory only — not persisted or synced.
          </p>
        </div>
      )}
    </div>
  );
};

