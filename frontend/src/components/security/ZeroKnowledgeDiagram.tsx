import React from 'react';
import { motion } from 'framer-motion';
import { User, Key, Lock, Shield, Server, Database, ArrowRight } from 'lucide-react';

const clientSteps = [
  { label: 'User Input', sub: 'Master Password', icon: User },
  { label: 'PBKDF2-SHA256', sub: '600k iterations + Salt', icon: Key },
  { label: 'AES-256-GCM', sub: 'Non-extractable MEK + 96-bit IV', icon: Lock },
];

const serverSteps = [
  { label: 'HTTPS / TLS', sub: 'Ciphertext in transit', icon: Shield },
  { label: 'Blind API Server', sub: 'OCC & Auth only (No MEK)', icon: Server },
  { label: 'PostgreSQL', sub: 'Stores ciphertext blob only', icon: Database },
];

export const ZeroKnowledgeDiagram: React.FC = () => {
  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold font-display text-brand-text">
            Zero-Knowledge Trust Architecture
          </h3>
          <p className="text-xs text-brand-muted">
            Cryptographic trust boundary separates client key derivation from blind cloud storage
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-brand-accent/15 text-brand-accent border border-brand-accent/30 self-start">
          Encryption Key Never Leaves Browser
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Browser Trust Zone */}
        <div className="p-4 rounded-xl bg-emerald-950/25 border border-brand-accent/30 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-accent">
            <span>BROWSER TRUST BOUNDARY (IN-MEMORY ONLY)</span>
            <Lock className="w-3.5 h-3.5" />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {clientSteps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <React.Fragment key={step.label}>
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.08 }}
                    className="flex-1 p-3 rounded-lg bg-brand-card border border-brand-border text-center"
                  >
                    <Icon className="w-4 h-4 text-brand-accent mx-auto mb-1" />
                    <div className="text-xs font-semibold text-brand-text">{step.label}</div>
                    <div className="text-[10px] text-brand-muted mt-0.5">{step.sub}</div>
                  </motion.div>
                  {idx < clientSteps.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-brand-accent shrink-0 self-center rotate-90 sm:rotate-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
          <p className="text-[11px] text-brand-muted">
            Two independent domain-separated PBKDF2 derivations: Authentication Proof (HMAC challenge) vs Master Encryption Key (AES-GCM).
          </p>
        </div>

        {/* Backend Blind Zone */}
        <div className="p-4 rounded-xl bg-violet-950/20 border border-violet-500/30 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-violet-300">
            <span>SERVER BOUNDARY (ENCRYPTED DATA ONLY)</span>
            <Database className="w-3.5 h-3.5" />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {serverSteps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <React.Fragment key={step.label}>
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25 + idx * 0.08 }}
                    className="flex-1 p-3 rounded-lg bg-brand-card border border-brand-border text-center"
                  >
                    <Icon className="w-4 h-4 text-violet-400 mx-auto mb-1" />
                    <div className="text-xs font-semibold text-brand-text">{step.label}</div>
                    <div className="text-[10px] text-brand-muted mt-0.5">{step.sub}</div>
                  </motion.div>
                  {idx < serverSteps.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-violet-400 shrink-0 self-center rotate-90 sm:rotate-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
          <p className="text-[11px] text-brand-muted">
            Backend stores opaque AES-256-GCM ciphertext, IV, authentication tag, and encrypted TOTP secrets. Zero plaintext vault access.
          </p>
        </div>
      </div>
    </div>
  );
};

