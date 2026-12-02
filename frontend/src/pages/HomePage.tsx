import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView, AnimatePresence } from 'framer-motion';
import {
  Shield,
  Lock,
  Zap,
  RefreshCw,
  CheckCircle,
  ArrowRight,
  Star,
  Cpu,
  Globe,
  Key,
  Fingerprint,
  BarChart3,
  Heart,
  X,
  Plus,
  Minus,
} from 'lucide-react';

// ── Animated Vault Illustration ─────────────────────────────────────────────
const VaultIllustration: React.FC = () => (
  <div className="relative w-full max-w-sm mx-auto select-none" aria-hidden="true">
    {/* Outer glow */}
    <div className="absolute inset-0 rounded-full bg-brand-accent/10 blur-3xl scale-125" />

    {/* Vault body */}
    <motion.div
      animate={{ y: [0, -10, 0] }}
      transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
      className="relative z-10"
    >
      <svg viewBox="0 0 320 320" className="w-full drop-shadow-2xl" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Background circle */}
        <circle cx="160" cy="160" r="130" fill="#1D2B23" stroke="#2B3A30" strokeWidth="2" />

        {/* Lock body */}
        <rect x="96" y="140" width="128" height="100" rx="12" fill="#2B3A30" stroke="#43D17D" strokeWidth="2" />

        {/* Lock shackle */}
        <path d="M120 140 V110 Q120 80 160 80 Q200 80 200 110 V140" stroke="#43D17D" strokeWidth="8" strokeLinecap="round" fill="none" />

        {/* Keyhole */}
        <circle cx="160" cy="185" r="14" fill="#101713" stroke="#43D17D" strokeWidth="2" />
        <rect x="155" y="195" width="10" height="20" rx="4" fill="#101713" stroke="#43D17D" strokeWidth="1.5" />

        {/* Orbiting data bits */}
        {[0, 60, 120, 180, 240, 300].map((deg, i) => {
          const rad = (deg * Math.PI) / 180;
          const cx = 160 + 155 * Math.cos(rad);
          const cy = 160 + 155 * Math.sin(rad);
          return (
            <motion.circle
              key={i}
              cx={cx}
              cy={cy}
              r={i % 2 === 0 ? 5 : 3}
              fill={i % 3 === 0 ? '#43D17D' : i % 3 === 1 ? '#A5E6BD' : '#A78BFA'}
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 2 + i * 0.3, repeat: Infinity, delay: i * 0.2 }}
            />
          );
        })}

        {/* Inner ring */}
        <circle cx="160" cy="160" r="130" stroke="#43D17D" strokeWidth="0.5" strokeDasharray="4 8" opacity="0.4" />
      </svg>
    </motion.div>

    {/* Floating encryption badge */}
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.6 }}
      className="absolute -right-4 top-16 bg-brand-card border border-brand-border rounded-xl px-3 py-2 shadow-card-hover text-xs font-medium text-brand-accent"
    >
      <div className="flex items-center gap-1.5">
        <Lock className="w-3 h-3" />
        AES-256-GCM
      </div>
    </motion.div>

    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.9 }}
      className="absolute -left-4 bottom-20 bg-brand-card border border-brand-border rounded-xl px-3 py-2 shadow-card-hover text-xs font-medium text-[#A78BFA]"
    >
      <div className="flex items-center gap-1.5">
        <Shield className="w-3 h-3" />
        Zero-Knowledge
      </div>
    </motion.div>
  </div>
);

// ── Feature Card ──────────────────────────────────────────────────────────────
interface FeatureCardProps {
  icon: React.ElementType;
  title: string;
  description: string;
  accent?: string;
}
const FeatureCard: React.FC<FeatureCardProps> = ({ icon: Icon, title, description, accent }) => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-60px' });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      whileHover={{ y: -4, boxShadow: '0 12px 40px -10px rgba(67,209,125,0.2)' }}
      className="p-6 rounded-2xl bg-brand-card border border-brand-border group cursor-default transition-colors hover:border-brand-accent/40"
    >
      <div className={`inline-flex p-3 rounded-xl mb-4 ${accent || 'bg-brand-accent/10 border border-brand-accent/20'}`}>
        <Icon className="w-5 h-5 text-brand-accent" />
      </div>
      <h3 className="font-display font-semibold text-brand-text mb-2">{title}</h3>
      <p className="text-sm text-brand-muted leading-relaxed">{description}</p>
    </motion.div>
  );
};

// ── FAQ Item ─────────────────────────────────────────────────────────────────
const faqs = [
  {
    q: 'What is Zero-Knowledge encryption?',
    a: 'With Zero-Knowledge architecture, your master password never leaves your device. All encryption and decryption happens locally in your browser. We store only the ciphertext — your data is mathematically impossible for us to read.',
  },
  {
    q: 'What happens if I forget my master password?',
    a: 'Because we operate on a true Zero-Knowledge model, we cannot recover your master password. Emergency recovery codes restore 2FA access if you lose your authenticator app, not a forgotten master password — nobody can decrypt your vault without your master password.',
  },
  {
    q: 'Is Vaultify open source?',
    a: "Yes. Vaultify's cryptographic foundation and backend are fully auditable. Trust is built through verification, not through promises.",
  },
  {
    q: 'Can Vaultify employees access my passwords?',
    a: 'No. We only receive an encrypted blob that is indistinguishable from random bytes without your master password. Our servers never see plaintext data or your encryption keys.',
  },
  {
    q: 'What encryption algorithms does Vaultify use?',
    a: 'Vaultify uses AES-256-GCM for vault encryption, PBKDF2-HMAC-SHA-256 with 600,000 iterations for key derivation, and HMAC-SHA-256 for zero-knowledge challenge-response authentication.',
  },
  {
    q: 'How does Two-Factor Authentication work with Zero-Knowledge?',
    a: 'Your TOTP secret is encrypted at rest on the server using AES-256-GCM before storage, and recovery codes are stored only as cryptographic hashes. 2FA adds an extra account login barrier without ever exposing your vault encryption keys.',
  },
];

const FaqItem: React.FC<{ q: string; a: string; i: number }> = ({ q, a, i }) => {
  const [open, setOpen] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: i * 0.08 }}
      className="border border-brand-border rounded-xl overflow-hidden"
    >
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-5 text-left bg-brand-card hover:bg-brand-surface transition-colors"
        aria-expanded={open}
      >
        <span className="font-medium text-brand-text text-sm">{q}</span>
        <span className="ml-4 shrink-0 text-brand-muted">
          {open ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <p className="px-5 pb-5 text-sm text-brand-muted leading-relaxed border-t border-brand-border pt-4 bg-brand-card">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// ── Main Landing Page ─────────────────────────────────────────────────────────
export const HomePage: React.FC = () => {
  const [navScrolled, setNavScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text overflow-x-hidden">
      {/* ── NAVBAR ── */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${navScrolled ? 'bg-brand-bg/90 backdrop-blur-md border-b border-brand-border shadow-lg' : 'bg-transparent'
          }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-brand-accent/15 border border-brand-accent/30 shadow-glow-brand">
              <Shield className="w-5 h-5 text-brand-accent" />
            </div>
            <span className="font-display font-bold text-brand-text tracking-tight text-lg">VAULTIFY</span>
          </div>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-6 text-sm">
            {[
              ['Features', '#features'],
              ['Security', '#security'],
              ['How It Works', '#how-it-works'],
              ['FAQ', '#faq'],
            ].map(([label, href]) => (
              <a
                key={label}
                href={href}
                className="text-brand-muted hover:text-brand-text transition-colors font-medium"
              >
                {label}
              </a>
            ))}
          </nav>

          {/* CTA */}
          <div className="hidden md:flex items-center gap-3">
            <Link to="/login" className="text-sm font-medium text-brand-muted hover:text-brand-text transition-colors px-4 py-2">
              Log In
            </Link>
            <Link
              to="/register"
              className="text-sm font-semibold px-4 py-2 rounded-xl bg-brand-accent text-brand-bg hover:bg-brand-accentLight transition-colors shadow-glow-brand"
            >
              Get Started
            </Link>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            className="md:hidden p-2 text-brand-muted hover:text-brand-text"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="md:hidden border-t border-brand-border bg-brand-surface overflow-hidden"
            >
              <div className="px-6 py-4 space-y-3">
                {[['Features', '#features'], ['Security', '#security'], ['How It Works', '#how-it-works'], ['FAQ', '#faq']].map(([l, h]) => (
                  <a key={l} href={h} onClick={() => setMobileMenuOpen(false)} className="block py-2 text-brand-muted hover:text-brand-text text-sm font-medium">{l}</a>
                ))}
                <div className="pt-3 border-t border-brand-border flex flex-col gap-2">
                  <Link to="/login" className="text-center py-2.5 rounded-xl border border-brand-border text-brand-muted text-sm font-medium hover:border-brand-accent/40 transition-colors">Log In</Link>
                  <Link to="/register" className="text-center py-2.5 rounded-xl bg-brand-accent text-brand-bg text-sm font-semibold hover:bg-brand-accentLight transition-colors">Get Started Free</Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ── HERO ── */}
      <section className="relative pt-28 pb-20 sm:pt-36 sm:pb-28 overflow-hidden">
        {/* Radial hero glow */}
        <div className="absolute inset-0 bg-hero-radial pointer-events-none" />
        {/* Dot grid */}
        <div
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, #43D17D 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* Left: Text */}
            <div>
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-accent/30 bg-brand-accent/10 text-brand-accent text-xs font-semibold mb-6"
              >
                <Star className="w-3 h-3" />
                Zero-Knowledge · Open Source · Privacy-First
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 }}
                className="text-4xl sm:text-5xl lg:text-6xl font-display font-extrabold text-brand-text leading-tight tracking-tight"
              >
                Your Digital Life.{' '}
                <span className="text-brand-accent">One Secure Vault.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.2 }}
                className="mt-6 text-lg text-brand-muted leading-relaxed max-w-lg"
              >
                Protect your digital identity with zero-knowledge encryption. Your passwords, your privacy, your control.
                Not even we can read your data.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="mt-8 flex flex-wrap gap-4"
              >
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight transition-all shadow-glow-brand hover:shadow-lg"
                >
                  Get Started Free
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href="#security"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-text transition-all text-sm font-medium"
                >
                  <Shield className="w-4 h-4" />
                  Explore Security
                </a>
              </motion.div>

              {/* Trust badges */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
                className="mt-10 flex flex-wrap gap-4"
              >
                {[
                  { icon: Lock, label: 'AES-256-GCM' },
                  { icon: Key, label: 'PBKDF2-SHA-256' },
                  { icon: Fingerprint, label: 'Zero-Knowledge' },
                  { icon: CheckCircle, label: 'Open Source' },
                ].map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-1.5 text-xs text-brand-muted">
                    <Icon className="w-3 h-3 text-brand-accent" />
                    {label}
                  </div>
                ))}
              </motion.div>
            </div>

            {/* Right: Illustration */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              <VaultIllustration />
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section id="features" className="py-20 sm:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-accent/30 bg-brand-accent/10 text-brand-accent text-xs font-semibold mb-4"
            >
              <Zap className="w-3 h-3" />
              Everything You Need
            </motion.div>
            <motion.h2
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="text-3xl sm:text-4xl font-display font-bold text-brand-text"
            >
              Built for Security.<br />Designed for Humans.
            </motion.h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <FeatureCard icon={Shield} title="Zero-Knowledge Architecture" description="Your master password derives encryption keys locally. We store encrypted ciphertext — never plaintext data or keys." />
            <FeatureCard icon={Lock} title="AES-256-GCM Encryption" description="Military-grade authenticated encryption with 256-bit keys and authenticated additional data to detect tampering." />
            <FeatureCard icon={Zap} title="Secure Password Generator" description="Cryptographically secure passwords using CSPRNG with configurable length, complexity, and character sets." />
            <FeatureCard icon={Fingerprint} title="Two-Factor Authentication" description="TOTP-based 2FA with encrypted secret storage. Recovery codes for account access if your authenticator is lost." />
            <FeatureCard icon={Globe} title="Encrypted Cloud Sync" description="Vault data is encrypted before it ever leaves your device. Sync across devices securely with zero trust on the server." />
            <FeatureCard icon={BarChart3} title="Password Health Monitoring" description="Audit your vault for weak, reused, and breached passwords with HIBP integration and entropy analysis." />
          </div>
        </div>
      </section>

      {/* ── SECURITY ── */}
      <section id="security" className="py-20 sm:py-28 bg-brand-surface/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, x: -24 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-accent/30 bg-brand-accent/10 text-brand-accent text-xs font-semibold mb-6">
                <ShieldCheck className="w-3 h-3" />
                Security Architecture
              </div>
              <h2 className="text-3xl sm:text-4xl font-display font-bold text-brand-text mb-6">
                Trust Through<br />
                <span className="text-brand-accent">Verification.</span>
              </h2>
              <div className="space-y-5">
                {[
                  { icon: Key, title: 'PBKDF2-SHA-256', desc: '600,000 iterations (HMAC-SHA-256) to derive your encryption key. Brute-force computationally infeasible.' },
                  { icon: Shield, title: 'Challenge-Response Auth', desc: 'HMAC-based zero-knowledge auth. Your password is never transmitted, not even hashed.' },
                  { icon: Cpu, title: 'Non-Extractable Keys', desc: 'WebCrypto API non-extractable CryptoKey objects. Keys cannot be exported from memory.' },
                  { icon: RefreshCw, title: 'Optimistic Concurrency', desc: 'Version-based vault updates prevent race conditions and stale data overwrites.' },
                ].map(({ icon: Icon, title, desc }) => (
                  <div key={title} className="flex gap-4">
                    <div className="shrink-0 mt-0.5 p-2 rounded-lg bg-brand-card border border-brand-border">
                      <Icon className="w-4 h-4 text-brand-accent" />
                    </div>
                    <div>
                      <div className="font-semibold text-brand-text text-sm">{title}</div>
                      <div className="text-xs text-brand-muted mt-1 leading-relaxed">{desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Security comparison table */}
            <motion.div
              initial={{ opacity: 0, x: 24 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
            >
              <div className="bg-brand-card border border-brand-border rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-brand-border">
                  <h3 className="font-display font-semibold text-brand-text">Vaultify vs. Traditional Managers</h3>
                </div>
                <div className="divide-y divide-brand-border">
                  {[
                    ['Zero-Knowledge Architecture', true, false],
                    ['Client-Side Encryption', true, false],
                    ['Non-Extractable Keys', true, false],
                    ['Open Source Crypto Core', true, false],
                    ['Encrypted 2FA Secrets', true, false],
                    ['Password Health Reports', true, true],
                    ['Cloud Sync', true, true],
                  ].map(([feature, vaultify, traditional]) => (
                    <div key={feature as string} className="flex items-center px-6 py-3 text-sm">
                      <span className="flex-1 text-brand-muted">{feature as string}</span>
                      {vaultify ? (
                        <CheckCircle className="w-4 h-4 text-brand-accent mr-10" />
                      ) : (
                        <X className="w-4 h-4 text-brand-danger mr-10" />
                      )}
                      {traditional ? (
                        <CheckCircle className="w-4 h-4 text-brand-muted" />
                      ) : (
                        <X className="w-4 h-4 text-brand-danger" />
                      )}
                    </div>
                  ))}
                  <div className="flex items-center px-6 py-3 text-xs font-semibold text-brand-muted bg-brand-surface/30">
                    <span className="flex-1" />
                    <span className="mr-6 text-brand-accent">Vaultify</span>
                    <span>Traditional</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="how-it-works" className="py-20 sm:py-28">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-accent/30 bg-brand-accent/10 text-brand-accent text-xs font-semibold mb-6"
          >
            <Zap className="w-3 h-3" />
            Four Simple Steps
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-3xl sm:text-4xl font-display font-bold text-brand-text mb-14"
          >
            How Vaultify Protects You
          </motion.h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: '01', icon: Key, title: 'Create Your Master Password', desc: 'Your master password never leaves your device. It derives your encryption key locally.' },
              { step: '02', icon: Lock, title: 'Encrypt Your Vault Locally', desc: 'All data is encrypted with AES-256-GCM before it touches the network.' },
              { step: '03', icon: Globe, title: 'Sync Encrypted Data Securely', desc: 'Only the encrypted blob is sent to our servers. We see only ciphertext.' },
              { step: '04', icon: Unlock, title: 'Unlock Your Secrets Anytime', desc: 'Decrypt locally with your master password on any device, anytime.' },
            ].map(({ step, icon: Icon, title, desc }, i) => (
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="relative p-6 rounded-2xl bg-brand-card border border-brand-border text-left group hover:border-brand-accent/30 transition-colors"
              >
                <div className="text-5xl font-display font-black text-brand-accent/10 absolute top-4 right-4">{step}</div>
                <div className="p-2.5 rounded-xl bg-brand-accent/10 border border-brand-accent/20 inline-flex mb-4">
                  <Icon className="w-5 h-5 text-brand-accent" />
                </div>
                <h3 className="font-display font-semibold text-brand-text text-sm mb-2">{title}</h3>
                <p className="text-xs text-brand-muted leading-relaxed">{desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="py-20 sm:py-28 bg-brand-surface/30">
        <div className="max-w-2xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-12">
            <motion.h2
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-3xl font-display font-bold text-brand-text mb-3"
            >
              Frequently Asked Questions
            </motion.h2>
            <p className="text-brand-muted text-sm">Everything you need to know about Vaultify's security model.</p>
          </div>
          <div className="space-y-3">
            {faqs.map((faq, i) => (
              <FaqItem key={i} q={faq.q} a={faq.a} i={i} />
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="py-20 sm:py-28">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="p-10 sm:p-14 rounded-3xl bg-brand-card border border-brand-accent/20 shadow-glow-brand relative overflow-hidden"
          >
            {/* BG glow */}
            <div className="absolute inset-0 bg-hero-radial pointer-events-none opacity-50" />
            <div className="relative">
              <div className="inline-flex p-4 rounded-2xl bg-brand-accent/15 border border-brand-accent/30 mb-6">
                <Shield className="w-8 h-8 text-brand-accent" />
              </div>
              <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-brand-text mb-4">
                Ready to Secure Your Digital Life?
              </h2>
              <p className="text-brand-muted mb-8 max-w-lg mx-auto">
                Join thousands who trust Vaultify with their digital identity. Free forever, no credit card required.
              </p>
              <div className="flex flex-wrap gap-4 justify-center">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl bg-brand-accent text-brand-bg font-bold hover:bg-brand-accentLight transition-all shadow-glow-brand text-sm"
                >
                  Create Free Vault
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-text transition-all text-sm"
                >
                  Sign In
                </Link>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="border-t border-brand-border py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid sm:grid-cols-3 gap-8 mb-8">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Shield className="w-4 h-4 text-brand-accent" />
                <span className="font-display font-bold text-brand-text">VAULTIFY</span>
              </div>
              <p className="text-xs text-brand-muted leading-relaxed">
                Your Secrets. Your Keys. Your Control.<br />
                Zero-Knowledge Password Manager.
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold text-brand-text mb-3 uppercase tracking-wider">Product</div>
              <div className="space-y-2">
                {[['Features', '#features'], ['Security', '#security'], ['How It Works', '#how-it-works']].map(([l, h]) => (
                  <a key={l} href={h} className="block text-xs text-brand-muted hover:text-brand-text transition-colors">{l}</a>
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-brand-text mb-3 uppercase tracking-wider">Account</div>
              <div className="space-y-2">
                <Link to="/login" className="block text-xs text-brand-muted hover:text-brand-text transition-colors">Log In</Link>
                <Link to="/register" className="block text-xs text-brand-muted hover:text-brand-text transition-colors">Create Account</Link>
              </div>
            </div>
          </div>
          <div className="pt-6 border-t border-brand-border flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-1 text-xs text-brand-muted">
              <Lock className="w-3 h-3 text-brand-accent" />
              <span>AES-256-GCM · PBKDF2 · Zero-Knowledge</span>
            </div>
            <div className="flex items-center gap-1 text-xs text-brand-muted">
              Made with <Heart className="w-3 h-3 text-red-400 mx-1" /> for privacy
            </div>
            <span className="text-xs text-brand-muted">© {new Date().getFullYear()} Vaultify</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

function ShieldCheck(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  );
}

function Unlock(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  );
}
