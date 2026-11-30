import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Star, Search, KeyRound, StickyNote, CreditCard, UserCircle, Copy, Pencil, X } from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { ItemModal } from '../components/vault/ItemModal';
import { VaultItem, VaultItemType } from '../types';
import { toast } from '../store/useToastStore';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';

const TypeIcon: React.FC<{ type: VaultItem['type'] }> = ({ type }) => {
  const map = {
    login: KeyRound,
    note: StickyNote,
    card: CreditCard,
    identity: UserCircle,
  };
  const Icon = map[type] || KeyRound;
  return <Icon className="w-4 h-4 text-brand-accent" />;
};

export const FavoritesPage: React.FC = () => {
  const { items, saveItem, toggleFavorite, isSyncing } = useVaultStore();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | VaultItemType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);

  const favorites = useMemo(() => {
    let r = items.filter((i) => i.favorite);
    if (typeFilter !== 'all') r = r.filter((i) => i.type === typeFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.username?.toLowerCase().includes(q) ||
          i.email?.toLowerCase().includes(q) ||
          i.fullName?.toLowerCase().includes(q) ||
          i.cardholderName?.toLowerCase().includes(q)
      );
    }
    return r;
  }, [items, typeFilter, search]);

  const handleSave = async (data: any) => {
    await saveItem(data);
    setModalOpen(false);
    toast.success('Saved', 'Favorite item updated and synced.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-display font-bold text-brand-text flex items-center gap-2">
          <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
          Favorites
        </h1>
        <p className="text-sm text-brand-muted mt-0.5">
          {favorites.length} starred item{favorites.length !== 1 ? 's' : ''} across your encrypted vault
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search favorites..."
            className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-brand-card border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto">
          {(['all', 'login', 'note', 'identity', 'card'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-2 rounded-xl text-xs font-medium capitalize transition-all ${
                typeFilter === t
                  ? 'bg-brand-accent text-brand-bg'
                  : 'bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text'
              }`}
            >
              {t === 'login' ? 'Passwords' : t === 'all' ? 'All' : `${t}s`}
            </button>
          ))}
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="p-14 rounded-2xl bg-brand-card border border-brand-border text-center">
          <Star className="w-8 h-8 text-brand-muted mx-auto mb-3" />
          <p className="text-brand-text font-medium mb-1">No favorites yet</p>
          <p className="text-brand-muted text-sm">
            Star any password, note, identity, or card for quick access here.
          </p>
        </div>
      ) : (
        <div className="bg-brand-card border border-brand-border rounded-2xl divide-y divide-brand-border overflow-hidden">
          <AnimatePresence>
            {favorites.map((item) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-brand-surface transition-colors"
              >
                <div className="p-2 rounded-lg bg-brand-accent/10 border border-brand-accent/20">
                  <TypeIcon type={item.type} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-brand-text truncate">{item.title}</div>
                  <div className="text-xs text-brand-muted truncate">
                    {item.username || item.email || item.cardholderName || item.fullName || item.type}
                  </div>
                </div>
                <div className="flex items-center gap-1">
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
                    className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 transition-colors"
                    title="Remove from favorites"
                  >
                    <Star className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button
                    onClick={() => {
                      setEditItem(item);
                      setModalOpen(true);
                    }}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5" />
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
    </div>
  );
};

