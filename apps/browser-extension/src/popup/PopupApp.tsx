import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  Lock,
  Unlock,
  KeyRound,
  Zap,
  ExternalLink,
  Settings,
} from 'lucide-react';
import { ExtensionStateSnapshot } from '../types/extension';
import { sendExtensionMessage } from '../lib/runtime';
import { AuthView } from '../components/AuthView';
import { VaultListView } from '../components/VaultListView';
import { GeneratorView } from '../components/GeneratorView';

export const PopupApp: React.FC = () => {
  const [state, setState] = useState<ExtensionStateSnapshot | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activeTabUrl, setActiveTabUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<'vault' | 'generator'>('vault');
  const [loading, setLoading] = useState(true);

  const refreshState = useCallback(async () => {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const currentTab = tabs[0];
      const tId = currentTab?.id ?? null;
      const tUrl = currentTab?.url ?? null;
      setActiveTabId(tId);
      setActiveTabUrl(tUrl);

      const snapshot = await sendExtensionMessage<ExtensionStateSnapshot>({
        type: 'GET_STATE',
        tabUrl: tUrl || undefined,
      });
      setState(snapshot);
    } catch {
      // Initial fallback handled by loading state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
    const onMsg = (msg: any) => {
      if (msg?.type === 'VAULT_LOCKED') {
        refreshState();
      }
    };
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(onMsg);
      return () => chrome.runtime.onMessage.removeListener(onMsg);
    }
    return undefined;
  }, [refreshState]);

  const handleLogin = async (email: string, masterPassword: string) => {
    const next = await sendExtensionMessage<ExtensionStateSnapshot>({
      type: 'LOGIN',
      email,
      masterPassword,
    });
    setState({
      ...next,
      activeTabUrl: activeTabUrl || next.activeTabUrl,
    });
    await refreshState();
  };

  const handleVerify2FA = async (code: string, isRecovery: boolean) => {
    await sendExtensionMessage<ExtensionStateSnapshot>({
      type: 'VERIFY_2FA',
      code,
      isRecovery,
    });
    await refreshState();
  };

  const handleUnlock = async (masterPassword: string) => {
    await sendExtensionMessage<ExtensionStateSnapshot>({
      type: 'UNLOCK',
      masterPassword,
    });
    await refreshState();
  };

  const handleLock = async () => {
    await sendExtensionMessage<ExtensionStateSnapshot>({ type: 'LOCK' });
    await refreshState();
  };

  const handleLogout = async () => {
    await sendExtensionMessage<ExtensionStateSnapshot>({ type: 'LOGOUT' });
    await refreshState();
  };

  const handleFill = async (credentialId: string): Promise<{ filled: boolean; message: string }> => {
    if (!activeTabId || !activeTabUrl) {
      throw new Error('No active browser tab available');
    }
    return sendExtensionMessage<{ filled: boolean; message: string }>({
      type: 'FILL_CREDENTIAL',
      tabId: activeTabId,
      tabUrl: activeTabUrl,
      credentialId,
    });
  };

  const handleOpenDashboard = () => {
    const url = `${state?.settings.webAppUrl || 'http://localhost:5173'}/dashboard`;
    chrome.tabs.create({ url });
  };

  const handleOpenOptions = () => {
    chrome.runtime.openOptionsPage();
  };

  const isUnlocked = state?.status === 'unlocked';

  return (
    <div className="flex flex-col h-[560px] w-[380px] bg-brand-bg text-brand-text">
      {/* Header */}
      <header className="px-3.5 py-2.5 border-b border-brand-border bg-brand-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-brand-card border border-brand-accent/30 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-brand-accent" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold tracking-wide text-brand-text leading-tight">
              VAULTIFY
            </div>
            <div className="flex items-center gap-1 text-[10px]">
              {isUnlocked ? (
                <span className="text-brand-accent flex items-center gap-1">
                  <Unlock className="w-2.5 h-2.5" /> Unlocked
                </span>
              ) : (
                <span className="text-brand-muted flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" /> Locked
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isUnlocked && (
            <button
              type="button"
              onClick={handleLock}
              className="px-2 py-1 rounded-lg bg-brand-card border border-brand-border hover:border-brand-accent/40 text-[11px] text-brand-muted hover:text-brand-text flex items-center gap-1"
              title="Lock Vault Now"
            >
              <Lock className="w-3 h-3 text-brand-accent" />
              Lock
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenDashboard}
            className="p-1.5 rounded-lg bg-brand-card border border-brand-border text-brand-muted hover:text-brand-accent"
            title="Open Vaultify Dashboard"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleOpenOptions}
            className="p-1.5 rounded-lg bg-brand-card border border-brand-border text-brand-muted hover:text-brand-accent"
            title="Extension Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {loading || !state ? (
          <div className="flex-1 flex items-center justify-center text-xs text-brand-muted">
            Initializing Vaultify extension…
          </div>
        ) : !isUnlocked ? (
          <div className="flex-1 overflow-y-auto">
            {tab === 'generator' ? (
              <GeneratorView />
            ) : (
              <AuthView
                status={state.status}
                user={state.user}
                onLogin={handleLogin}
                onVerify2FA={handleVerify2FA}
                onUnlock={handleUnlock}
                onLogout={handleLogout}
                onOpenOptions={handleOpenOptions}
              />
            )}
          </div>
        ) : tab === 'vault' ? (
          <div className="flex-1 min-h-0">
            <VaultListView
              activeTabUrl={activeTabUrl}
              matchingCredentials={state.matchingCredentials || []}
              allCredentials={state.allCredentials || []}
              onFillCredential={handleFill}
              onSyncVault={async () => {
                await sendExtensionMessage({ type: 'SYNC_VAULT' });
                await refreshState();
              }}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <GeneratorView />
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="border-t border-brand-border bg-brand-surface px-3 py-1.5 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setTab('vault')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'vault'
              ? 'bg-brand-accent/15 text-brand-accent border border-brand-accent/30'
              : 'text-brand-muted hover:text-brand-text'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          Vault
        </button>
        <button
          type="button"
          onClick={() => setTab('generator')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'generator'
              ? 'bg-brand-accent/15 text-brand-accent border border-brand-accent/30'
              : 'text-brand-muted hover:text-brand-text'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          Generator
        </button>
      </nav>
    </div>
  );
};

