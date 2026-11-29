import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Lock,
  KeyRound,
  CreditCard,
  FileText,
  UserCheck,
  Star,
  Copy,
  ExternalLink,
  Trash2,
  Edit,
  ShieldCheck,
  Sparkles,
  Eye,
  EyeOff,
  ShieldAlert,
  ArrowDownUp,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Loading } from '../components/ui/Loading';
import { ItemModal } from '../components/vault/ItemModal';
import { PasswordGeneratorModal } from '../components/vault/PasswordGeneratorModal';
import { BackupModal } from '../components/vault/BackupModal';
import { useVaultStore } from '../store/useVaultStore';
import { useAuthStore } from '../store/useAuthStore';
import { VaultItem, VaultItemType } from '../types';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';
import { toast } from '../store/useToastStore';

export const VaultPage: React.FC = () => {
  const { lockVault } = useAuthStore();
  const {
    items,
    selectedItem,
    vaultVersion,
    isLoading,
    isSyncing,
    searchTerm,
    activeFilter,
    loadAndDecryptVault,
    saveItem,
    deleteItem,
    toggleFavorite,
    selectItem,
    setSearchTerm,
    setActiveFilter,
  } = useVaultStore();

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VaultItem | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    loadAndDecryptVault();
  }, []);

  // Filtered & Searched items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Type Filter
      if (activeFilter === 'favorites' && !item.favorite) return false;
      if (activeFilter !== 'all' && activeFilter !== 'favorites' && item.type !== activeFilter) {
        return false;
      }

      // Search Filter
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(query);
        const matchesUser = item.username?.toLowerCase().includes(query);
        const matchesUrl = item.url?.toLowerCase().includes(query);
        const matchesTags = item.tags?.some((t) => t.toLowerCase().includes(query));
        return matchesTitle || matchesUser || matchesUrl || matchesTags;
      }

      return true;
    });
  }, [items, activeFilter, searchTerm]);

  // Select first item automatically if none selected
  useEffect(() => {
    if (!selectedItem && filteredItems.length > 0) {
      selectItem(filteredItems[0]);
    }
  }, [filteredItems, selectedItem]);

  const handleCreateNew = () => {
    setEditingItem(null);
    setIsItemModalOpen(true);
  };

  const handleEdit = (item: VaultItem) => {
    setEditingItem(item);
    setIsItemModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to permanently delete this secret item?')) {
      await deleteItem(id);
      toast.success('Item Deleted', 'Ciphertext re-encrypted and synchronized.');
    }
  };

  const getItemIcon = (type: VaultItemType) => {
    switch (type) {
      case 'login':
        return <Lock className="w-4 h-4 text-cyan-400" />;
      case 'card':
        return <CreditCard className="w-4 h-4 text-emerald-400" />;
      case 'note':
        return <FileText className="w-4 h-4 text-amber-400" />;
      case 'identity':
        return <UserCheck className="w-4 h-4 text-purple-400" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-vault-800">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-cyan-400" />
            Zero-Knowledge Vault
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
            <span>Client AES-256-GCM Encrypted</span>
            <span className="text-slate-600">•</span>
            <span className="text-emerald-400 font-mono">Sync Version: v{vaultVersion}</span>
            {isSyncing && <span className="text-cyan-400 text-[11px] animate-pulse">Syncing...</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Link to="/auditor">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ShieldAlert className="w-4 h-4 text-amber-400" />}
            >
              Audit Health
            </Button>
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsBackupModalOpen(true)}
            leftIcon={<ArrowDownUp className="w-4 h-4 text-cyan-400" />}
          >
            Import / Export
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsGeneratorOpen(true)}
            leftIcon={<Sparkles className="w-4 h-4 text-cyan-400" />}
          >
            Generator
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleCreateNew}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            New Item
          </Button>

          <Button
            variant="danger"
            size="sm"
            onClick={lockVault}
            leftIcon={<Lock className="w-4 h-4" />}
          >
            Lock
          </Button>
        </div>
      </div>

      {/* Main Vault Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[600px]">
        {/* Left Sidebar Filters (3 Cols) */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-3 rounded-xl bg-vault-900 border border-vault-800 space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3 py-1 block">
              Categories
            </span>

            {[
              { id: 'all', label: 'All Items', icon: <KeyRound className="w-4 h-4" />, count: items.length },
              {
                id: 'favorites',
                label: 'Favorites',
                icon: <Star className="w-4 h-4 text-amber-400" />,
                count: items.filter((i) => i.favorite).length,
              },
              {
                id: 'login',
                label: 'Logins',
                icon: <Lock className="w-4 h-4 text-cyan-400" />,
                count: items.filter((i) => i.type === 'login').length,
              },
              {
                id: 'card',
                label: 'Credit Cards',
                icon: <CreditCard className="w-4 h-4 text-emerald-400" />,
                count: items.filter((i) => i.type === 'card').length,
              },
              {
                id: 'note',
                label: 'Secure Notes',
                icon: <FileText className="w-4 h-4 text-amber-400" />,
                count: items.filter((i) => i.type === 'note').length,
              },
              {
                id: 'identity',
                label: 'Identities',
                icon: <UserCheck className="w-4 h-4 text-purple-400" />,
                count: items.filter((i) => i.type === 'identity').length,
              },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveFilter(cat.id as any)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  activeFilter === cat.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-vault-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {cat.icon}
                  <span>{cat.label}</span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-vault-950 text-slate-400">
                  {cat.count}
                </span>
              </button>
            ))}
          </div>

          {/* Security Status Box */}
          <div className="p-4 rounded-xl bg-vault-950 border border-vault-800 text-xs space-y-2">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>In-Memory Safe State</span>
            </div>
            <p className="text-slate-400 leading-relaxed text-[11px]">
              Master Encryption Key is non-extractable. Locking purges volatile memory.
            </p>
          </div>
        </div>

        {/* Middle Items List (4 Cols) */}
        <div className="lg:col-span-4 space-y-3">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Search secrets, usernames, URLs..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-vault-900 border border-vault-800 text-slate-100 placeholder-slate-500 rounded-xl text-xs pl-9 pr-3 py-2.5 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Items Container */}
          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {isLoading ? (
              <Loading size="md" label="Decrypting vault..." />
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-vault-900/50 border border-vault-800/60 space-y-3">
                <Lock className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">No items match your query.</p>
                <Button variant="outline" size="sm" onClick={handleCreateNew}>
                  Create First Secret
                </Button>
              </div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => selectItem(item)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-cyan-500/10 border-cyan-500/40 shadow-glow-cyan'
                        : 'bg-vault-900/80 border-vault-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-vault-950 border border-vault-800 shrink-0">
                        {getItemIcon(item.type)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                          {item.title}
                          {item.favorite && <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />}
                        </h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.username || item.cardholderName || item.url || 'Secure entry'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Pane (5 Cols) */}
        <div className="lg:col-span-5">
          {selectedItem ? (
            <Card variant="glow" className="space-y-5 border-vault-800 sticky top-20">
              <div className="flex items-start justify-between pb-3 border-b border-vault-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-vault-950 border border-vault-800">
                    {getItemIcon(selectedItem.type)}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      {selectedItem.title}
                      <button
                        onClick={() => toggleFavorite(selectedItem.id)}
                        className="text-slate-500 hover:text-amber-400"
                        title="Toggle Favorite"
                      >
                        <Star
                          className={`w-4 h-4 ${selectedItem.favorite ? 'text-amber-400 fill-amber-400' : ''}`}
                        />
                      </button>
                    </h2>
                    <span className="text-[11px] text-cyan-400 capitalize font-mono">{selectedItem.type}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEdit(selectedItem)}
                    leftIcon={<Edit className="w-3.5 h-3.5" />}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleDelete(selectedItem.id)}
                    leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                  >
                    Delete
                  </Button>
                </div>
              </div>

              {/* Login Details */}
              {selectedItem.type === 'login' && (
                <div className="space-y-3">
                  {selectedItem.username && (
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 flex justify-between items-center">
                      <div className="min-w-0 pr-2">
                        <span className="text-[10px] uppercase font-bold text-slate-500 block">Username</span>
                        <span className="text-xs text-slate-200 font-mono truncate block select-all">
                          {selectedItem.username}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboardWithAutoClear(selectedItem.username!, 'Username')}
                        className="p-1.5 rounded-lg bg-vault-850 hover:bg-vault-800 text-slate-300 hover:text-white"
                        title="Copy Username"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {selectedItem.password && (
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 flex justify-between items-center">
                      <div className="min-w-0 pr-2">
                        <span className="text-[10px] uppercase font-bold text-slate-500 block">Password</span>
                        <span className="text-xs text-cyan-300 font-mono truncate block select-all">
                          {showPassword ? selectedItem.password : '••••••••••••••••'}
                        </span>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="p-1.5 rounded-lg bg-vault-850 hover:bg-vault-800 text-slate-300 hover:text-white"
                          title={showPassword ? 'Hide' : 'Reveal'}
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboardWithAutoClear(selectedItem.password!, 'Password')}
                          className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-400"
                          title="Copy Password with 30s auto-clear"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedItem.url && (
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 flex justify-between items-center">
                      <div className="min-w-0 pr-2">
                        <span className="text-[10px] uppercase font-bold text-slate-500 block">Website</span>
                        <a
                          href={selectedItem.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-cyan-400 hover:underline truncate block flex items-center gap-1"
                        >
                          {selectedItem.url}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Payment Card Details */}
              {selectedItem.type === 'card' && (
                <div className="space-y-3">
                  {selectedItem.cardNumber && (
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-500 block">Card Number</span>
                        <span className="text-xs text-slate-200 font-mono select-all">
                          {showPassword ? selectedItem.cardNumber : `•••• •••• •••• ${selectedItem.cardNumber.slice(-4)}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboardWithAutoClear(selectedItem.cardNumber!, 'Card Number')}
                        className="p-1.5 rounded-lg bg-vault-850 hover:bg-vault-800 text-slate-300"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Expires</span>
                      <span className="text-xs text-slate-200 font-mono">{selectedItem.cardExpiry || 'N/A'}</span>
                    </div>
                    <div className="p-3 rounded-lg bg-vault-950 border border-vault-800">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">CVV</span>
                      <span className="text-xs text-slate-200 font-mono">
                        {showPassword ? selectedItem.cardCvv : '•••'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Notes Details */}
              {selectedItem.notes && (
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Secure Notes</span>
                  <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 text-xs text-slate-300 whitespace-pre-wrap font-mono select-all">
                    {selectedItem.notes}
                  </div>
                </div>
              )}

              {/* Tags */}
              {selectedItem.tags && selectedItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {selectedItem.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-vault-850 text-cyan-400 border border-vault-800"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="text-[10px] text-slate-500 pt-3 border-t border-vault-800 flex justify-between">
                <span>Created: {new Date(selectedItem.createdAt).toLocaleDateString()}</span>
                <span>Updated: {new Date(selectedItem.updatedAt).toLocaleDateString()}</span>
              </div>
            </Card>
          ) : (
            <div className="h-full flex items-center justify-center p-8 rounded-2xl bg-vault-900/40 border border-vault-800/60 text-center text-slate-500 text-xs">
              Select an item from the list to view decrypted credentials.
            </div>
          )}
        </div>
      </div>

      {/* Item Create/Edit Modal */}
      <ItemModal
        isOpen={isItemModalOpen}
        onClose={() => setIsItemModalOpen(false)}
        initialItem={editingItem}
        onSave={saveItem}
        isLoading={isSyncing}
      />

      {/* Standalone Password Generator Modal */}
      <PasswordGeneratorModal
        isOpen={isGeneratorOpen}
        onClose={() => setIsGeneratorOpen(false)}
      />

      {/* Backup Import/Export Modal */}
      <BackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
      />
    </div>
  );
};
