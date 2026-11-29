import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  KeyRound,
  StickyNote,
  CreditCard,
  UserCircle,
  Copy,
  Pencil,
  Trash2,
  Star,
  Globe,
  Filter,
  LayoutGrid,
  LayoutList,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { ItemModal } from '../components/vault/ItemModal';
import { VaultItem, VaultItemType } from '../types';
import { toast } from '../store/useToastStore';

// ── Helpers ────────────────────────────────────────────────────────────────────
const TYPE_LABELS: Record<string, string> = {
  all: 'All Items', login: 'Passwords', note: 'Notes', card: 'Cards', identity: 'Identities', favorites: 'Favorites',
};

const TypeIcon: React.FC<{ type: VaultItem['type']; className?: string }> = ({ type, className = 'w-4 h-4' }) => {
  const map = {
    login:    KeyRound,
    note:     StickyNote,
    card:     CreditCard,
    identity: UserCircle,
  };
  const Icon = map[type] || KeyRound;
  return <Icon className={className} />;
};

const typeColor = (type: VaultItem['type']) => {
  const m: Record<string, string> = {
    login: 'text-brand-accent bg-brand-accent/10 border-brand-accent/20',
    note: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
    card: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
    identity: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  };
  return m[type] || m.login;
};

// ── Password Mask ─────────────────────────────────────────────────────────────
const PasswordMask: React.FC<{ password: string }> = ({ password }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <span className="flex items-center gap-1.5">
      <span className="font-mono text-xs">
        {revealed ? password : '•'.repeat(Math.min(password.length, 12))}
      </span>
      <button
        onClick={(e) => { e.stopPropagation(); setRevealed(!revealed); }}
        className="text-brand-muted hover:text-brand-text transition-colors"
        title={revealed ? 'Hide' : 'Show'}
      >
        {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
      </button>
    </span>
  );
};

// ── Confirm Delete Dialog ────────────────────────────────────────────────────
const ConfirmDeleteDialog: React.FC<{
  itemTitle: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ itemTitle, onConfirm, onCancel }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
    onClick={onCancel}
  >
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.9, opacity: 0 }}
      onClick={(e) => e.stopPropagation()}
      className="bg-brand-card border border-brand-border rounded-2xl p-6 max-w-sm w-full shadow-card-hover"
    >
      <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 mx-auto mb-4">
        <Trash2 className="w-5 h-5 text-red-400" />
      </div>
      <h3 className="text-base font-display font-semibold text-brand-text text-center mb-2">Delete Item?</h3>
      <p className="text-sm text-brand-muted text-center mb-6">
        "<span className="text-brand-text">{itemTitle}</span>" will be permanently removed from your vault and re-encrypted.
      </p>
      <div className="flex gap-3">
        <button
          onClick={onCancel}
          className="flex-1 py-2.5 rounded-xl border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-text transition-all text-sm font-medium"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="flex-1 py-2.5 rounded-xl bg-red-500 text-white hover:bg-red-400 transition-all text-sm font-semibold"
        >
          Delete
        </button>
      </div>
    </motion.div>
  </motion.div>
);

// ── Main Passwords Page ───────────────────────────────────────────────────────
export const PasswordsPage: React.FC = () => {
  const { items, saveItem, deleteItem, toggleFavorite, isSyncing } = useVaultStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | VaultItemType | 'favorites'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null);

  // Filter & search
  const filtered = useMemo(() => {
    let result = items;
    if (activeFilter === 'favorites') result = result.filter((i) => i.favorite);
    else if (activeFilter !== 'all') result = result.filter((i) => i.type === activeFilter);
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      result = result.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.username?.toLowerCase().includes(q) ||
          i.url?.toLowerCase().includes(q) ||
          i.notes?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [items, activeFilter, searchTerm]);

  const openCreate = () => { setEditItem(null); setModalOpen(true); };
  const openEdit = (item: VaultItem) => { setEditItem(item); setModalOpen(true); };
  const handleSave = async (data: any) => {
    await saveItem(data);
    setModalOpen(false);
    toast.success('Saved', 'Vault encrypted and synced.');
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('Deleted', 'Item removed from encrypted vault.');
  };
  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied', `${label} copied to clipboard.`);
    } catch {
      toast.error('Copy Failed', 'Clipboard access denied.');
    }
  };

  const filters: Array<{ key: 'all' | VaultItemType | 'favorites'; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'login', label: 'Passwords' },
    { key: 'note', label: 'Notes' },
    { key: 'card', label: 'Cards' },
    { key: 'identity', label: 'Identities' },
    { key: 'favorites', label: 'Favorites' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text">{TYPE_LABELS[activeFilter]}</h1>
          <p className="text-sm text-brand-muted mt-0.5">{filtered.length} item{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors shadow-glow-brand shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Item
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search vault..."
            className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-brand-card border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {/* View toggle */}
        <div className="flex border border-brand-border rounded-xl overflow-hidden shrink-0">
          <button
            onClick={() => setViewMode('list')}
            className={`px-3 py-2 ${viewMode === 'list' ? 'bg-brand-accent text-brand-bg' : 'bg-brand-card text-brand-muted hover:text-brand-text'} transition-colors`}
          >
            <LayoutList className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode('grid')}
            className={`px-3 py-2 ${viewMode === 'grid' ? 'bg-brand-accent text-brand-bg' : 'bg-brand-card text-brand-muted hover:text-brand-text'} transition-colors`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setActiveFilter(f.key)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              activeFilter === f.key
                ? 'bg-brand-accent text-brand-bg shadow-glow-brand'
                : 'bg-brand-card border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-text'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Items */}
      {isSyncing && (
        <div className="flex items-center gap-2 text-xs text-brand-muted px-1">
          <div className="w-3 h-3 border border-brand-accent/30 border-t-brand-accent rounded-full animate-spin" />
          Encrypting and syncing vault…
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="p-14 rounded-2xl bg-brand-card border border-brand-border text-center">
          <Filter className="w-8 h-8 text-brand-muted mx-auto mb-3" />
          <p className="text-brand-text font-medium mb-1">
            {searchTerm ? 'No results found' : 'No items here'}
          </p>
          <p className="text-brand-muted text-sm mb-5">
            {searchTerm ? `Nothing matches "${searchTerm}"` : 'Add your first item to get started.'}
          </p>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-brand-card border border-brand-border rounded-2xl divide-y divide-brand-border overflow-hidden">
          <AnimatePresence>
            {filtered.map((item) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-brand-surface transition-colors group"
              >
                {/* Type icon */}
                <div className={`p-2 rounded-lg border ${typeColor(item.type)} shrink-0`}>
                  <TypeIcon type={item.type} className="w-3.5 h-3.5" />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-brand-text truncate">{item.title}</span>
                    {item.favorite && <Star className="w-3 h-3 text-amber-400 shrink-0 fill-amber-400" />}
                  </div>
                  <div className="text-xs text-brand-muted truncate">
                    {item.username || item.cardholderName || item.fullName || item.url || item.type}
                  </div>
                </div>

                {/* Password cell */}
                {item.password && (
                  <div className="hidden sm:block text-brand-muted">
                    <PasswordMask password={item.password} />
                  </div>
                )}

                {/* URL */}
                {item.url && (
                  <a
                    href={item.url.startsWith('http') ? item.url : `https://${item.url}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden md:block p-1.5 rounded-lg text-brand-muted hover:text-brand-accent transition-colors"
                    onClick={(e) => e.stopPropagation()}
                    title="Open URL"
                  >
                    <Globe className="w-3.5 h-3.5" />
                  </a>
                )}

                {/* Actions */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {item.password && (
                    <button
                      onClick={() => copyToClipboard(item.password!, 'Password')}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                      title="Copy password"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => toggleFavorite(item.id)}
                    className={`p-1.5 rounded-lg transition-colors ${item.favorite ? 'text-amber-400 hover:text-amber-300' : 'text-brand-muted hover:text-amber-400'}`}
                    title="Toggle favorite"
                  >
                    <Star className={`w-3.5 h-3.5 ${item.favorite ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    onClick={() => openEdit(item)}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      ) : (
        // Grid view
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <AnimatePresence>
            {filtered.map((item) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                whileHover={{ y: -2 }}
                className="p-4 rounded-2xl bg-brand-card border border-brand-border hover:border-brand-accent/30 transition-all group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className={`p-2 rounded-lg border ${typeColor(item.type)}`}>
                    <TypeIcon type={item.type} className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-1">
                    {item.favorite && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />}
                  </div>
                </div>
                <div className="mb-3">
                  <div className="text-sm font-semibold text-brand-text truncate">{item.title}</div>
                  <div className="text-xs text-brand-muted truncate mt-0.5">
                    {item.username || item.cardholderName || item.fullName || item.url || '—'}
                  </div>
                </div>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  {item.password && (
                    <button
                      onClick={() => copyToClipboard(item.password!, 'Password')}
                      className="flex-1 py-1.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  )}
                  <button
                    onClick={() => openEdit(item)}
                    className="flex-1 py-1.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 border border-brand-border hover:border-red-500/30 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Item Modal */}
      <ItemModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialItem={editItem}
        isLoading={isSyncing}
      />

      {/* Delete Confirm */}
      <AnimatePresence>
        {deleteTarget && (
          <ConfirmDeleteDialog
            itemTitle={deleteTarget.title}
            onConfirm={confirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

