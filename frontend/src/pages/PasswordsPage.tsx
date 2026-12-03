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
  ArrowUpDown,
  Tag,
  Calendar,
  Share2,
} from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { ItemModal } from '../components/vault/ItemModal';
import { ShareModal } from '../components/vault/ShareModal';
import { AttachmentsSection } from '../components/vault/AttachmentsSection';
import { VaultItem, VaultItemType, VaultSortOption } from '../types';
import { toast } from '../store/useToastStore';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';
import { VAULT_CATEGORIES } from '../validators/vaultSchemas';

const TYPE_LABELS: Record<string, string> = {
  all: 'All Items',
  login: 'Passwords',
  note: 'Notes',
  card: 'Cards',
  identity: 'Identities',
  favorites: 'Favorites',
};

const TypeIcon: React.FC<{ type: VaultItem['type']; className?: string }> = ({
  type,
  className = 'w-4 h-4',
}) => {
  const map = {
    login: KeyRound,
    note: StickyNote,
    card: CreditCard,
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

const PasswordMask: React.FC<{ password: string }> = ({ password }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <span className="flex items-center gap-1.5">
      <span className="font-mono text-xs">
        {revealed ? password : '•'.repeat(Math.min(password.length, 12))}
      </span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setRevealed(!revealed);
        }}
        className="text-brand-muted hover:text-brand-text transition-colors"
        title={revealed ? 'Hide' : 'Show'}
      >
        {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
      </button>
    </span>
  );
};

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
      <h3 className="text-base font-display font-semibold text-brand-text text-center mb-2">
        Delete Item?
      </h3>
      <p className="text-sm text-brand-muted text-center mb-6">
        &ldquo;<span className="text-brand-text">{itemTitle}</span>&rdquo; will be permanently removed from your vault and re-encrypted.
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

const ViewItemModal: React.FC<{
  item: VaultItem;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onShare: () => void;
  onToggleFavorite: () => void;
}> = ({ item, onClose, onEdit, onDelete, onShare, onToggleFavorite }) => {
  const [revealPassword, setRevealPassword] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-brand-card border border-brand-border rounded-2xl p-6 max-w-lg w-full shadow-card-hover space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2.5 rounded-xl border ${typeColor(item.type)}`}>
              <TypeIcon type={item.type} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-display font-bold text-brand-text truncate">{item.title}</h2>
              <span className="text-xs text-brand-muted">{item.category || 'General'}</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToggleFavorite}
              className={`p-2 rounded-lg border border-brand-border transition-colors ${
                item.favorite ? 'text-amber-400 bg-amber-500/10' : 'text-brand-muted hover:text-amber-400'
              }`}
              title="Toggle favorite"
            >
              <Star className={`w-4 h-4 ${item.favorite ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-brand-muted hover:text-brand-text"
              aria-label="Close detail view"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          {item.url && (
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-brand-muted">Website URL</div>
                <a
                  href={item.url.startsWith('http') ? item.url : `https://${item.url}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-accent hover:underline truncate block text-xs mt-0.5"
                >
                  {item.url}
                </a>
              </div>
              <Globe className="w-4 h-4 text-brand-muted shrink-0" />
            </div>
          )}

          {item.username && (
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-brand-muted">Username</div>
                <div className="text-brand-text truncate mt-0.5">{item.username}</div>
              </div>
              <button
                onClick={() => copyToClipboardWithAutoClear(item.username!, 'Username')}
                className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                title="Copy username"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          )}

          {item.email && (
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-brand-muted">Email</div>
                <div className="text-brand-text truncate mt-0.5">{item.email}</div>
              </div>
              <button
                onClick={() => copyToClipboardWithAutoClear(item.email!, 'Email')}
                className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                title="Copy email"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          )}

          {item.password && (
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-brand-muted">Password</div>
                <div className="font-mono text-brand-text break-all mt-0.5">
                  {revealPassword ? item.password : '••••••••••••'}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setRevealPassword(!revealPassword)}
                  className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text transition-colors"
                  title={revealPassword ? 'Hide' : 'Reveal'}
                >
                  {revealPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => copyToClipboardWithAutoClear(item.password!, 'Password')}
                  className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                  title="Copy password"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {item.notes && (
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-[11px] uppercase tracking-wider text-brand-muted mb-1">Notes</div>
              <p className="text-xs text-brand-text whitespace-pre-wrap leading-relaxed">{item.notes}</p>
            </div>
          )}

          {item.tags && item.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-brand-muted" />
              {item.tags.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-md bg-brand-surface border border-brand-border text-[11px] text-brand-muted"
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-brand-muted pt-2 border-t border-brand-border">
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Created: {new Date(item.createdAt).toLocaleDateString()}
            </span>
            <span>Updated: {new Date(item.updatedAt).toLocaleDateString()}</span>
          </div>

          <AttachmentsSection itemId={item.id} />
        </div>

        <div className="flex gap-3 pt-2">
          <button
            onClick={onEdit}
            className="flex-1 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors flex items-center justify-center gap-2"
          >
            <Pencil className="w-4 h-4" /> Edit
          </button>
          <button
            onClick={onShare}
            className="px-4 py-2.5 rounded-xl border border-brand-border text-brand-text hover:border-brand-accent/40 hover:text-brand-accent text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Share2 className="w-4 h-4" /> Share
          </button>
          <button
            onClick={onDelete}
            className="px-4 py-2.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

export const PasswordsPage: React.FC = () => {
  const { items, saveItem, deleteItem, toggleFavorite, isSyncing } = useVaultStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | VaultItemType | 'favorites'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<VaultSortOption>('recently_updated');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);
  const [viewItem, setViewItem] = useState<VaultItem | null>(null);
  const [shareItem, setShareItem] = useState<VaultItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null);

  const filtered = useMemo(() => {
    let result = items;
    if (activeFilter === 'favorites') result = result.filter((i) => i.favorite);
    else if (activeFilter !== 'all') result = result.filter((i) => i.type === activeFilter);

    if (categoryFilter !== 'all') {
      result = result.filter((i) => (i.category || 'General') === categoryFilter);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      result = result.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.username?.toLowerCase().includes(q) ||
          i.email?.toLowerCase().includes(q) ||
          i.url?.toLowerCase().includes(q) ||
          i.notes?.toLowerCase().includes(q) ||
          i.fullName?.toLowerCase().includes(q) ||
          i.cardholderName?.toLowerCase().includes(q) ||
          i.category?.toLowerCase().includes(q) ||
          i.tags?.some((t) => t.toLowerCase().includes(q))
      );
    }

    return [...result].sort((a, b) => {
      if (sortBy === 'alphabetical') return a.title.localeCompare(b.title);
      if (sortBy === 'recently_added') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [items, activeFilter, categoryFilter, searchTerm, sortBy]);

  const openCreate = () => {
    setEditItem(null);
    setModalOpen(true);
  };
  const openEdit = (item: VaultItem) => {
    setViewItem(null);
    setEditItem(item);
    setModalOpen(true);
  };
  const handleSave = async (data: any) => {
    await saveItem(data);
    setModalOpen(false);
    toast.success('Saved', 'Vault encrypted and synced.');
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    if (viewItem?.id === deleteTarget.id) setViewItem(null);
    setDeleteTarget(null);
    toast.success('Deleted', 'Item removed from encrypted vault.');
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
          <p className="text-sm text-brand-muted mt-0.5">
            {filtered.length} item{filtered.length !== 1 ? 's' : ''}
          </p>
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
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search vault..."
            className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-brand-card border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex gap-2 shrink-0 flex-wrap">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-2 rounded-xl bg-brand-card border border-brand-border text-brand-text text-xs focus:outline-none focus:border-brand-accent"
          >
            <option value="all">All Categories</option>
            {VAULT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-card border border-brand-border text-xs text-brand-muted">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as VaultSortOption)}
              aria-label="Sort items"
              className="bg-transparent text-brand-text focus:outline-none"
            >
              <option value="recently_updated" className="bg-brand-card">Recently Updated</option>
              <option value="recently_added" className="bg-brand-card">Recently Added</option>
              <option value="alphabetical" className="bg-brand-card">Alphabetical (A-Z)</option>
            </select>
          </div>

          <div className="flex border border-brand-border rounded-xl overflow-hidden">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-2 ${viewMode === 'list' ? 'bg-brand-accent text-brand-bg' : 'bg-brand-card text-brand-muted hover:text-brand-text'} transition-colors`}
              title="List view"
            >
              <LayoutList className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-2 ${viewMode === 'grid' ? 'bg-brand-accent text-brand-bg' : 'bg-brand-card text-brand-muted hover:text-brand-text'} transition-colors`}
              title="Grid view"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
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
                onClick={() => setViewItem(item)}
                className="flex items-center gap-3 px-4 py-3 hover:bg-brand-surface transition-colors group cursor-pointer"
              >
                <div className={`p-2 rounded-lg border ${typeColor(item.type)} shrink-0`}>
                  <TypeIcon type={item.type} className="w-3.5 h-3.5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-brand-text truncate">{item.title}</span>
                    {item.favorite && <Star className="w-3 h-3 text-amber-400 shrink-0 fill-amber-400" />}
                    {item.category && (
                      <span className="hidden md:inline-block text-[10px] px-1.5 py-0.5 rounded bg-brand-surface border border-brand-border text-brand-muted">
                        {item.category}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-brand-muted truncate">
                    {item.username || item.email || item.cardholderName || item.fullName || item.url || item.type}
                  </div>
                </div>

                {item.password && (
                  <div className="hidden sm:block text-brand-muted">
                    <PasswordMask password={item.password} />
                  </div>
                )}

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

                <div
                  className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.password && (
                    <button
                      onClick={() => copyToClipboardWithAutoClear(item.password!, 'Password')}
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
                    onClick={() => setShareItem(item)}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                    title="Share securely"
                  >
                    <Share2 className="w-3.5 h-3.5" />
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
                onClick={() => setViewItem(item)}
                className="p-4 rounded-2xl bg-brand-card border border-brand-border hover:border-brand-accent/30 transition-all group cursor-pointer"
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
                    {item.username || item.email || item.cardholderName || item.fullName || item.url || '—'}
                  </div>
                </div>
                <div
                  className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.password && (
                    <button
                      onClick={() => copyToClipboardWithAutoClear(item.password!, 'Password')}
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

      <ItemModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialItem={editItem}
        isLoading={isSyncing}
      />

      <AnimatePresence>
        {viewItem && (
          <ViewItemModal
            item={viewItem}
            onClose={() => setViewItem(null)}
            onEdit={() => openEdit(viewItem)}
            onShare={() => {
              setShareItem(viewItem);
              setViewItem(null);
            }}
            onDelete={() => setDeleteTarget(viewItem)}
            onToggleFavorite={() => toggleFavorite(viewItem.id)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareItem && (
          <ShareModal
            item={shareItem}
            onClose={() => setShareItem(null)}
          />
        )}
      </AnimatePresence>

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
