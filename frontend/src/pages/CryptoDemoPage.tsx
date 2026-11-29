import React, { useState } from 'react';
import {
  AlertTriangle,
  Lock,
  Unlock,
  KeyRound,
  Shield,
  FileCode,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Cpu,
  Sparkles,
  Zap
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card';
import { toast } from '../store/useToastStore';
import {
  deriveEncryptionKey,
  deriveAuthenticationCredential,
  encryptVault,
  decryptVault,
  generateSalt,
  generateSecurePassword,
  bytesToBase64,
  base64ToBytes,
  benchmarkPBKDF2,
  BenchmarkResult,
  EncryptedVaultEnvelope,
  CRYPTO_CONSTANTS,
} from '../lib/crypto';

export const CryptoDemoPage: React.FC = () => {
  // Input States
  const [password, setPassword] = useState('MasterSecretKey#2026!');
  const [iterations, setIterations] = useState(100000);
  const [saltBytes, setSaltBytes] = useState<Uint8Array>(() => generateSalt(32));
  const [jsonInput, setJsonInput] = useState(
    JSON.stringify(
      {
        site: 'https://github.com',
        username: 'octocat@vaultify.local',
        password: 'CorrectHorseBatteryStaple!2026',
        notes: 'Personal multi-factor backup keys',
        tags: ['work', 'infrastructure', '2fa'],
      },
      null,
      2
    )
  );

  // Output States
  const [envelope, setEnvelope] = useState<EncryptedVaultEnvelope | null>(null);
  const [decryptedResult, setDecryptedResult] = useState<string>('');
  const [authCredentialInfo, setAuthCredentialInfo] = useState<{
    authKeyHash: string;
    authKeyBase64: string;
  } | null>(null);

  // Performance & Status
  const [isLoading, setIsLoading] = useState(false);
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([]);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'success' | 'error' | null>(null);

  // Regenerate Salt
  const handleRegenerateSalt = () => {
    const newSalt = generateSalt(32);
    setSaltBytes(newSalt);
    toast.info('New Salt Generated', '32 bytes of CSPRNG entropy.');
  };

  // Generate Unbiased Secure Password
  const handleGeneratePassword = () => {
    const pw = generateSecurePassword({
      length: 22,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
    });
    setGeneratedPassword(pw);
    toast.success('Generated Secure Password', 'Unbiased CSPRNG rejection sampling applied.');
  };

  // Execute Encryption Workflow
  const handleEncrypt = async () => {
    setIsLoading(true);
    setStatusMessage(null);
    try {
      let parsedPayload: any;
      try {
        parsedPayload = JSON.parse(jsonInput);
      } catch {
        throw new Error('Input payload is not valid JSON. Please fix syntax.');
      }

      const startTime = performance.now();

      // 1. Derive non-extractable Encryption Key
      const key = await deriveEncryptionKey(password, saltBytes, iterations);

      // 2. Derive independent Auth Credential for domain separation demo
      const authCred = await deriveAuthenticationCredential(password, saltBytes, iterations);
      setAuthCredentialInfo({
        authKeyHash: authCred.authProofHashHex,
        authKeyBase64: authCred.authKeyBase64,
      });

      // 3. Encrypt with AES-256-GCM
      const env = await encryptVault(parsedPayload, key, {
        aad: 'vaultify-v1:demo-payload',
      });

      const duration = Math.round(performance.now() - startTime);
      setEnvelope(env);
      setDecryptedResult('');
      setStatusType('success');
      setStatusMessage(`Encryption successful in ${duration}ms! Derived 256-bit key & generated 96-bit IV.`);
      toast.success('Encrypted with AES-256-GCM', `${duration}ms total computation.`);
    } catch (err) {
      setStatusType('error');
      setStatusMessage((err as Error).message);
      toast.error('Encryption Failed', (err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  // Execute Decryption Workflow
  const handleDecrypt = async () => {
    if (!envelope) {
      toast.warning('No Ciphertext', 'Encrypt a payload first.');
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);
    try {
      const startTime = performance.now();

      // Re-derive the key from the entered password & salt
      const key = await deriveEncryptionKey(password, saltBytes, iterations);

      // Decrypt and verify 128-bit authentication tag + AAD
      const result = await decryptVault(envelope, key, {
        expectedAad: 'vaultify-v1:demo-payload',
      });

      const duration = Math.round(performance.now() - startTime);
      setDecryptedResult(JSON.stringify(result, null, 2));
      setStatusType('success');
      setStatusMessage(`Decryption & tag verification verified in ${duration}ms!`);
      toast.success('Decryption Successful', '128-bit GCM tag verified intact.');
    } catch (err) {
      setDecryptedResult('');
      setStatusType('error');
      setStatusMessage((err as Error).message);
      toast.error('Decryption Failed', (err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  // Tamper Simulation: Invert a bit in ciphertext
  const handleTamperCiphertext = () => {
    if (!envelope) return;
    try {
      const bytes = base64ToBytes(envelope.ciphertext);
      bytes[0] ^= 0x01; // flip single bit
      setEnvelope({ ...envelope, ciphertext: bytesToBase64(bytes) });
      toast.warning('Ciphertext Tampered', 'Single bit flipped. Decryption should fail safe.');
    } catch (e) {
      console.error(e);
    }
  };

  // Tamper Simulation: Modify IV
  const handleTamperIV = () => {
    if (!envelope) return;
    try {
      const bytes = base64ToBytes(envelope.iv);
      bytes[bytes.length - 1] ^= 0x01;
      setEnvelope({ ...envelope, iv: bytesToBase64(bytes) });
      toast.warning('IV Tampered', 'Single bit flipped in IV. Verification should fail.');
    } catch (e) {
      console.error(e);
    }
  };

  // Benchmark Run
  const handleRunBenchmark = async () => {
    setIsBenchmarking(true);
    try {
      const results = await benchmarkPBKDF2([50000, 100000, 300000, 600000]);
      setBenchmarks(results);
      toast.success('Benchmark Finished', 'Evaluated up to 600,000 iterations.');
    } catch (err) {
      toast.error('Benchmark Error', (err as Error).message);
    } finally {
      setIsBenchmarking(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Development Warning Banner */}
      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
        <div className="text-xs leading-relaxed">
          <span className="font-bold uppercase tracking-wider block text-amber-200">
            Development-Only Cryptography Test Harness
          </span>
          This view is strictly for inspecting Web Crypto API primitives, key derivations, and tampering
          resilience in client memory. Never input actual production secrets or real personal credentials into
          this test page.
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Shield className="w-7 h-7 text-cyan-400" />
            Client-Side Cryptography Playground
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            PBKDF2-HMAC-SHA256 • Non-Extractable CryptoKey • AES-256-GCM (96-bit IV / 128-bit Tag)
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRunBenchmark}
            isLoading={isBenchmarking}
            leftIcon={<Cpu className="w-4 h-4" />}
          >
            Run PBKDF2 Benchmark
          </Button>
        </div>
      </div>

      {/* Benchmark Results (if executed) */}
      {benchmarks.length > 0 && (
        <Card variant="subtle" className="border-cyan-500/20">
          <div className="flex items-center justify-between pb-3 border-b border-vault-800">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-cyan-400" />
              PBKDF2 Client-Side Benchmark Results
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">Web Crypto API Native Thread</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
            {benchmarks.map((b) => (
              <div key={b.iterations} className="p-3 rounded-lg bg-vault-950 border border-vault-800 text-center">
                <span className="text-xs text-slate-400 block font-mono">
                  {b.iterations.toLocaleString()} iters
                </span>
                <span className="text-lg font-bold text-cyan-400 font-mono">{b.durationMs} ms</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Main Grid: Inputs vs Outputs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Left Column: Derivation & Plaintext Input */}
        <div className="space-y-5">
          <Card variant="default">
            <CardHeader>
              <CardTitle>
                <KeyRound className="w-5 h-5 text-cyan-400" />
                1. Master Key Derivation Parameters
              </CardTitle>
              <CardDescription>
                Parameters never leave browser memory. Encryption keys are non-extractable.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                label="Sample Master Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                isPasswordToggleable
                helperText="Volatile memory only; never transmitted."
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    PBKDF2 Iterations
                  </label>
                  <select
                    value={iterations}
                    onChange={(e) => setIterations(Number(e.target.value))}
                    className="w-full bg-vault-900 border border-vault-800 text-slate-100 rounded-lg text-sm px-3 py-2 focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value={10000}>10,000 (Fast Testing)</option>
                    <option value={100000}>100,000 (Medium)</option>
                    <option value={300000}>300,000 (Hardened)</option>
                    <option value={CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS}>
                      600,000 (OWASP Production Target)
                    </option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Salt (32 Bytes Base64)
                    </label>
                    <button
                      type="button"
                      onClick={handleRegenerateSalt}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 focus:outline-none"
                    >
                      <RefreshCw className="w-3 h-3" /> New
                    </button>
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={bytesToBase64(saltBytes)}
                    className="w-full bg-vault-950 border border-vault-800 text-slate-400 rounded-lg text-xs px-3 py-2.5 font-mono truncate cursor-default"
                  />
                </div>
              </div>

              {/* Password Generator Feature */}
              <div className="pt-2 border-t border-vault-800/60">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    Unbiased Password Generator
                  </span>
                  <Button variant="ghost" size="sm" onClick={handleGeneratePassword}>
                    Generate (22 chars)
                  </Button>
                </div>
                {generatedPassword && (
                  <div className="p-2.5 rounded bg-vault-950 border border-cyan-500/30 text-cyan-300 font-mono text-xs break-all flex justify-between items-center">
                    <span>{generatedPassword}</span>
                    <button
                      type="button"
                      onClick={() => setPassword(generatedPassword)}
                      className="text-[10px] text-slate-400 hover:text-white px-2 py-1 bg-vault-800 rounded"
                    >
                      Use as Password
                    </button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card variant="default">
            <CardHeader>
              <CardTitle>
                <FileCode className="w-5 h-5 text-cyan-400" />
                2. Sample JSON Vault Payload
              </CardTitle>
              <CardDescription>
                Arbitrary structured data serialized to UTF-8 bytes before AES-256-GCM encryption.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <textarea
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                rows={9}
                className="w-full bg-vault-950 border border-vault-800 text-slate-100 rounded-lg p-3 font-mono text-xs focus:outline-none focus:border-cyan-500 resize-y"
              />

              <Button
                variant="primary"
                size="md"
                className="w-full font-bold shadow-glow-cyan"
                isLoading={isLoading}
                onClick={handleEncrypt}
                leftIcon={<Lock className="w-4 h-4" />}
              >
                Derive Key & Encrypt Vault
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Encrypted Envelope & Decryption Output */}
        <div className="space-y-5">
          <Card variant="glow">
            <CardHeader>
              <div className="flex justify-between items-start">
                <div>
                  <CardTitle>
                    <Lock className="w-5 h-5 text-cyan-400" />
                    3. Encrypted Vault Envelope
                  </CardTitle>
                  <CardDescription>
                    Structured versioned ciphertext with 96-bit IV and 128-bit authentication tag.
                  </CardDescription>
                </div>
                {envelope && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    AES-256-GCM
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {envelope ? (
                <>
                  <div className="space-y-2 text-xs font-mono">
                    <div className="p-2.5 rounded bg-vault-950 border border-vault-800 space-y-1">
                      <div className="text-slate-400">
                        <span className="text-cyan-400">Version:</span> {envelope.version} |{' '}
                        <span className="text-cyan-400">Algorithm:</span> {envelope.algorithm}
                      </div>
                      <div className="text-slate-400 truncate">
                        <span className="text-cyan-400">96-bit IV:</span> {envelope.iv}
                      </div>
                      <div className="text-slate-400 truncate">
                        <span className="text-cyan-400">128-bit Tag:</span> {envelope.tag}
                      </div>
                      <div className="text-slate-400 truncate">
                        <span className="text-cyan-400">Ciphertext:</span> {envelope.ciphertext.substring(0, 48)}...
                      </div>
                    </div>
                  </div>

                  {/* Tampering Testing Buttons */}
                  <div className="pt-2 border-t border-vault-800/60">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Simulate Tampering Attacks (Verify AEAD Integrity):
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="danger" size="sm" onClick={handleTamperCiphertext}>
                        Flip Ciphertext Bit
                      </Button>
                      <Button variant="outline" size="sm" onClick={handleTamperIV}>
                        Corrupt 96-bit IV
                      </Button>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="md"
                    className="w-full font-bold"
                    isLoading={isLoading}
                    onClick={handleDecrypt}
                    leftIcon={<Unlock className="w-4 h-4 text-emerald-400" />}
                  >
                    Verify & Decrypt Vault
                  </Button>
                </>
              ) : (
                <div className="py-12 text-center text-slate-500 text-xs">
                  Click &ldquo;Derive Key &amp; Encrypt Vault&rdquo; to produce the encrypted payload.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Decrypted Payload Result */}
          <Card variant="default">
            <CardHeader>
              <CardTitle>
                <Unlock className="w-5 h-5 text-emerald-400" />
                4. Decrypted Plaintext Output
              </CardTitle>
              <CardDescription>
                Decrypted only after the 128-bit authentication tag passes verification.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {decryptedResult ? (
                <pre className="p-3 rounded-lg bg-vault-950 border border-emerald-500/30 text-emerald-300 font-mono text-xs overflow-x-auto max-h-56">
                  {decryptedResult}
                </pre>
              ) : (
                <div className="py-8 text-center text-slate-500 text-xs font-mono">
                  No decrypted data in memory yet.
                </div>
              )}

              {/* Status Indicator */}
              {statusMessage && (
                <div
                  className={`mt-4 p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${statusType === 'success'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : 'bg-red-500/10 text-red-400 border border-red-500/30'
                    }`}
                >
                  {statusType === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{statusMessage}</span>
                </div>
              )}

              {/* Domain Separation Auth Hash Information */}
              {authCredentialInfo && (
                <div className="mt-4 pt-3 border-t border-vault-800 text-[11px] text-slate-400 space-y-1 font-mono">
                  <div className="text-slate-300 font-bold uppercase tracking-wider text-[10px]">
                    Orthogonal Authentication Proof Hash (For Server Login):
                  </div>
                  <div className="p-2 rounded bg-vault-950 border border-vault-800 truncate text-slate-300">
                    {authCredentialInfo.authKeyHash}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Derived from separate domain. Cannot decrypt the vault even if leaked to server.
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>
    </div>
  );
};
