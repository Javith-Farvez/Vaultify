import React, { useEffect, useState } from 'react';
import { Shield, Save, Lock, Clock, Globe, LogOut, CheckCircle2, AlertCircle } from 'lucide-react';
import { ExtensionSettings, ExtensionStateSnapshot } from '../types/extension';
import { DEFAULT_EXTENSION_SETTINGS } from '../lib/storage';
import { sendExtensionMessage } from '../lib/runtime';

export const OptionsApp: React.FC = () => {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_EXTENSION_SETTINGS);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    sendExtensionMessage<ExtensionStateSnapshot>({ type: 'GET_STATE' })
      .then((snap) => {
        setSettings(snap.settings);
        setUserEmail(snap.user?.email || null);
      })
      .catch((err) => setErrorMsg(err.message));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const updated = await sendExtensionMessage<ExtensionStateSnapshot>({
        type: 'UPDATE_SETTINGS',
        settings,
      });
      setSettings(updated.settings);

      // Request Chrome MV3 optional_host_permissions for custom HTTPS backends cleanly under user gesture
      const origin = new URL(updated.settings.apiUrl).origin;
      let permissionNote = '';
      if (
        origin.startsWith('https://') &&
        typeof chrome !== 'undefined' &&
        chrome.permissions?.request
      ) {
        const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
        if (!granted) {
          permissionNote =
            ' Host access permission was declined — grant site permission if network requests are blocked.';
        }
      }
      setStatusMsg(`Settings saved cleanly.${permissionNote}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save settings');
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-card border border-brand-accent/30 flex items-center justify-center">
            <Shield className="w-5 h-5 text-brand-accent" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-brand-text">Vaultify Extension Settings</h1>
            <p className="text-xs text-brand-muted">
              Configure server connection, strict origin matching, and inactivity lock behavior.
            </p>
          </div>
        </div>
        {userEmail && (
          <button
            type="button"
            onClick={async () => {
              await sendExtensionMessage({ type: 'LOGOUT' });
              setUserEmail(null);
              setStatusMsg('Logged out and cleared session token.');
            }}
            className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Log Out ({userEmail})
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-brand-accent/10 border border-brand-accent/30 text-xs text-brand-accent flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-5"
      >
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
            Vaultify Backend API URL
          </label>
          <input
            type="url"
            value={settings.apiUrl}
            onChange={(e) => setSettings((s) => ({ ...s, apiUrl: e.target.value }))}
            required
            className="w-full px-3.5 py-2 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text font-mono focus:outline-none focus:border-brand-accent"
          />
          <p className="text-[11px] text-brand-muted">
            Requires HTTPS in production (or http://localhost for local development).
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
            Vaultify Web Dashboard URL
          </label>
          <input
            type="url"
            value={settings.webAppUrl}
            onChange={(e) => setSettings((s) => ({ ...s, webAppUrl: e.target.value }))}
            required
            className="w-full px-3.5 py-2 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text font-mono focus:outline-none focus:border-brand-accent"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-brand-accent" />
            Auto-Lock Timeout
          </label>
          <select
            value={settings.autoLockMinutes}
            onChange={(e) =>
              setSettings((s) => ({ ...s, autoLockMinutes: Number(e.target.value) }))
            }
            className="w-full px-3.5 py-2 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
          >
            {[1, 5, 10, 15, 30].map((m) => (
              <option key={m} value={m}>
                {m} minute{m > 1 ? 's' : ''}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-surface border border-brand-border cursor-pointer">
          <input
            type="checkbox"
            checked={settings.allowSubdomainMatch}
            onChange={(e) =>
              setSettings((s) => ({ ...s, allowSubdomainMatch: e.target.checked }))
            }
            className="mt-0.5 w-4 h-4 accent-[#43D17D]"
          />
          <div>
            <div className="text-xs font-semibold text-brand-text flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-brand-accent" />
              Allow Same-Site Subdomain Matching
            </div>
            <p className="text-[11px] text-brand-muted mt-0.5">
              When disabled (strictest), only exact scheme + hostname + port origins match. When enabled, HTTPS subdomains (e.g. login.example.com for example.com) also match safely.
            </p>
          </div>
        </label>

        <button
          type="submit"
          className="px-4 py-2.5 rounded-lg bg-brand-accent hover:bg-brand-accentLight text-brand-bg font-semibold text-xs flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          Save Preferences
        </button>
      </form>

      <div className="p-5 rounded-2xl bg-brand-surface border border-brand-border space-y-2 text-xs text-brand-muted">
        <div className="font-semibold text-brand-text flex items-center gap-1.5">
          <Lock className="w-4 h-4 text-brand-accent" />
          Extension Zero-Knowledge Security Model
        </div>
        <ul className="list-disc pl-5 space-y-1">
          <li>Master Passwords and encryption keys are never persisted to extension storage.</li>
          <li>The ephemeral session token is stored only in MV3 <code className="text-brand-accent">chrome.storage.session</code> and cleared upon browser exit or logout.</li>
          <li>Autofill injects strictly into top-level frames (<code className="text-brand-accent">allFrames: false</code>) upon explicit click, never into cross-origin iframes.</li>
        </ul>
      </div>
    </div>
  );
};

