import React, { useState } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import {
  generateSecurePassword,
  generatePassphrase,
  estimateSecretStrength,
} from '../lib/crypto';
import { copyToClipboardBestEffort } from '../lib/runtime';

export const GeneratorView: React.FC = () => {
  const [mode, setMode] = useState<'password' | 'passphrase'>('password');
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [wordCount, setWordCount] = useState(5);
  const [secret, setSecret] = useState(() => generateSecurePassword({ length: 20 }));
  const [copied, setCopied] = useState(false);

  const regenerate = (
    nextMode: 'password' | 'passphrase' = mode,
    len = length,
    u = uppercase,
    l = lowercase,
    n = numbers,
    s = symbols,
    wc = wordCount
  ) => {
    setCopied(false);
    if (nextMode === 'passphrase') {
      setSecret(generatePassphrase({ wordCount: wc, capitalize: true, includeNumber: true }));
      return;
    }
    const anyOn = u || l || n || s;
    setSecret(
      generateSecurePassword({
        length: len,
        includeUppercase: u,
        includeLowercase: anyOn ? l : true,
        includeNumbers: n,
        includeSymbols: s,
      })
    );
  };

  const strength = estimateSecretStrength(secret, mode, {
    uppercase,
    lowercase,
    numbers,
    symbols,
    wordCount,
    includeNumber: true,
  });

  const handleCopy = async () => {
    const ok = await copyToClipboardBestEffort(secret, 30);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="p-3.5 space-y-3.5">
      <div className="flex rounded-lg bg-brand-card border border-brand-border p-1 text-xs">
        {(['password', 'passphrase'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              regenerate(m);
            }}
            className={`flex-1 py-1 rounded-md font-semibold capitalize ${
              mode === m ? 'bg-brand-accent text-brand-bg' : 'text-brand-muted hover:text-brand-text'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      <div className="p-3 rounded-xl bg-brand-card border border-brand-border space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-mono text-xs text-brand-text break-all select-all">{secret}</div>
          <div className="flex gap-1 shrink-0">
            <button
              type="button"
              onClick={() => regenerate()}
              className="p-1.5 rounded-lg bg-brand-surface border border-brand-border text-brand-muted hover:text-brand-accent"
              title="Regenerate"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="p-1.5 rounded-lg bg-brand-accent/15 border border-brand-accent/30 text-brand-accent"
              title="Copy (30s best-effort clear)"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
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
        <div className="space-y-3 p-3 rounded-xl bg-brand-card border border-brand-border text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-brand-muted">Length</span>
              <span className="text-brand-accent font-mono font-semibold">{length}</span>
            </div>
            <input
              type="range"
              min={8}
              max={64}
              value={length}
              onChange={(e) => {
                const v = Number(e.target.value);
                setLength(v);
                regenerate('password', v, uppercase, lowercase, numbers, symbols, wordCount);
              }}
              className="w-full accent-[#43D17D]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['Uppercase', uppercase, (v: boolean) => { setUppercase(v); regenerate('password', length, v, lowercase, numbers, symbols, wordCount); }],
                ['Lowercase', lowercase, (v: boolean) => { setLowercase(v); regenerate('password', length, uppercase, v, numbers, symbols, wordCount); }],
                ['Numbers', numbers, (v: boolean) => { setNumbers(v); regenerate('password', length, uppercase, lowercase, v, symbols, wordCount); }],
                ['Symbols', symbols, (v: boolean) => { setSymbols(v); regenerate('password', length, uppercase, lowercase, numbers, v, wordCount); }],
              ] as Array<[string, boolean, (v: boolean) => void]>
            ).map(([label, checked, onChange]) => (
              <label
                key={label}
                className="flex items-center gap-2 p-2 rounded-lg bg-brand-surface border border-brand-border cursor-pointer text-[11px] text-brand-muted"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => onChange(e.target.checked)}
                  className="accent-[#43D17D]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2 p-3 rounded-xl bg-brand-card border border-brand-border text-xs">
          <div className="flex justify-between">
            <span className="text-brand-muted">Words (512-word list)</span>
            <span className="text-brand-accent font-mono font-semibold">{wordCount}</span>
          </div>
          <input
            type="range"
            min={3}
            max={10}
            value={wordCount}
            onChange={(e) => {
              const wc = Number(e.target.value);
              setWordCount(wc);
              regenerate('passphrase', length, uppercase, lowercase, numbers, symbols, wc);
            }}
            className="w-full accent-[#43D17D]"
          />
        </div>
      )}

      {copied && (
        <div className="text-[11px] text-brand-accentLight text-center">
          Copied! Best-effort clipboard clear scheduled in 30s.
        </div>
      )}
    </div>
  );
};

