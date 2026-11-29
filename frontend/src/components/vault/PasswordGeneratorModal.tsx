import React, { useState } from 'react';
import { X, Copy, RefreshCw, Sparkles, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/Card';
import { generateSecurePassword } from '../../lib/crypto';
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
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [password, setPassword] = useState(() =>
    generateSecurePassword({ length: 20 })
  );

  if (!isOpen) return null;

  const handleGenerate = () => {
    const pw = generateSecurePassword({
      length,
      includeUppercase: uppercase,
      includeLowercase: lowercase,
      includeNumbers: numbers,
      includeSymbols: symbols,
    });
    setPassword(pw);
  };

  const handleCopy = async () => {
    await copyToClipboardWithAutoClear(password, 'Password');
  };

  const handleApply = () => {
    if (onSelectPassword) {
      onSelectPassword(password);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-vault-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <Card variant="glow" className="max-w-md w-full border-cyan-500/30">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            Unbiased Password Generator
          </CardTitle>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg focus:outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </CardHeader>

        <CardContent className="space-y-4 pt-2">
          {/* Password Display Box */}
          <div className="p-3.5 rounded-xl bg-vault-950 border border-vault-800 flex items-center justify-between gap-2">
            <span className="font-mono text-sm text-cyan-300 break-all select-all font-semibold">
              {password}
            </span>
            <div className="flex gap-1 shrink-0">
              <button
                type="button"
                onClick={handleGenerate}
                className="p-1.5 rounded-lg bg-vault-850 hover:bg-vault-800 text-slate-300 hover:text-white transition-colors"
                title="Regenerate"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="p-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 transition-colors"
                title="Copy with 30s auto-clear"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Length Slider */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300 font-semibold">Length:</span>
              <span className="text-cyan-400 font-mono font-bold">{length} characters</span>
            </div>
            <input
              type="range"
              min={10}
              max={64}
              value={length}
              onChange={(e) => {
                setLength(Number(e.target.value));
                handleGenerate();
              }}
              className="w-full accent-cyan-400 bg-vault-800 cursor-pointer"
            />
          </div>

          {/* Character Classes Toggles */}
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
            <label className="flex items-center gap-2 p-2 rounded-lg bg-vault-950 border border-vault-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={uppercase}
                onChange={(e) => {
                  setUppercase(e.target.checked);
                  handleGenerate();
                }}
                className="accent-cyan-400 rounded"
              />
              <span>Uppercase (A-Z)</span>
            </label>

            <label className="flex items-center gap-2 p-2 rounded-lg bg-vault-950 border border-vault-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={lowercase}
                onChange={(e) => {
                  setLowercase(e.target.checked);
                  handleGenerate();
                }}
                className="accent-cyan-400 rounded"
              />
              <span>Lowercase (a-z)</span>
            </label>

            <label className="flex items-center gap-2 p-2 rounded-lg bg-vault-950 border border-vault-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={numbers}
                onChange={(e) => {
                  setNumbers(e.target.checked);
                  handleGenerate();
                }}
                className="accent-cyan-400 rounded"
              />
              <span>Numbers (0-9)</span>
            </label>

            <label className="flex items-center gap-2 p-2 rounded-lg bg-vault-950 border border-vault-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={symbols}
                onChange={(e) => {
                  setSymbols(e.target.checked);
                  handleGenerate();
                }}
                className="accent-cyan-400 rounded"
              />
              <span>Symbols (!@#$)</span>
            </label>
          </div>
        </CardContent>

        <CardFooter className="flex justify-between gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={handleCopy} leftIcon={<Copy className="w-3.5 h-3.5" />}>
              Copy Password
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

