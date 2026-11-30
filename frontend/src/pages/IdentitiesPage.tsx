import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, UserCircle, Star, Trash2, Pencil, X, Mail, Phone, MapPin, Copy } from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { ItemModal } from '../components/vault/ItemModal';
import { VaultItem } from '../types';
import { toast } from '../store/useToastStore';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';

const ConfirmDelete: React.FC<{ title: string; onConfirm: () => void; onCancel: () => void }> = ({
  title,
  onConfirm,
  onCancel,
}) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
    onClick={onCancel}
  >
    <motion.div
      initial={{ scale: 0.9 }}
      animate={{ scale: 1 }}
      exit={{ scale: 0.9 }}
      onClick={(e) => e.stopPropagation()}
      className="bg-brand-card border border-brand-border rounded-2xl p-6 max-w-sm w-full"
    >
      <div className="text-center mb-5">
        <Trash2 className="w-8 h-8 text-red-400 mx-auto mb-3" />
        <h3 className="font-semibold text-brand-text">Delete &ldquo;{title}&rdquo;?</h3>
        <p className="text-sm text-brand-muted mt-1">This identity will be permanently removed.</p>
      </div>
      <div className="flex gap-3">
        <button
          onClick={onCancel}
          className="flex-1 py-2.5 rounded-xl border border-brand-border text-brand-muted text-sm font-medium hover:border-brand-accent/40"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-400"
        >
          Delete
        </button>
      </div>
    </motion.div>
  </motion.div>
);

export const IdentitiesPage: React.FC = () => {
  const { items, saveItem, deleteItem, toggleFavorite, isSyncing } = useVaultStore();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null);

  const identities = useMemo(() => {
    let r = items.filter((i) => i.type === 'identity');
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.fullName?.toLowerCase().includes(q) ||
          i.email?.toLowerCase().includes(q) ||
          i.city?.toLowerCase().includes(q) ||
          i.country?.toLowerCase().includes(q)
      );
    }
    return r;
  }, [items, search]);

  const handleSave = async (data: any) => {
    await saveItem({ ...data, type: 'identity' });
    setModalOpen(false);
    toast.success('Saved', 'Identity encrypted and synced.');
  };
  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('Deleted', 'Identity removed from vault.');
  };

  const formatAddress = (id: VaultItem) =>
    [id.address, id.city, id.state, id.postalCode, id.country].filter(Boolean).join(', ');

  const copyIdentityInfo = (id: VaultItem) => {
    const lines = [
      id.fullName,
      id.email,
      id.phone,
      formatAddress(id),
    ]
      .filter(Boolean)
      .join('\n');
    if (lines) {
      copyToClipboardWithAutoClear(lines, 'Identity details');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text">Identities</h1>
          <p className="text-sm text-brand-muted mt-0.5">
            {identities.length} {identities.length === 1 ? 'identity' : 'identities'}
          </p>
        </div>
        <button
          onClick={() => {
            setEditItem(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors shadow-glow-brand shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Identity
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search identities..."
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

      {identities.length === 0 ? (
        <div className="p-14 rounded-2xl bg-brand-card border border-brand-border text-center">
          <UserCircle className="w-8 h-8 text-brand-muted mx-auto mb-3" />
          <p className="text-brand-text font-medium mb-1">{search ? 'No results' : 'No identities yet'}</p>
          <p className="text-brand-muted text-sm mb-5">
            Store personal info, addresses, and contact details securely.
          </p>
          <button
            onClick={() => {
              setEditItem(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors"
          >
            <Plus className="w-4 h-4" /> Add First Identity
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <AnimatePresence>
            {identities.map((identity) => {
              const fullAddress = formatAddress(identity);
              return (
                <motion.div
                  key={identity.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  whileHover={{ y: -2 }}
                  className="p-5 rounded-2xl bg-brand-card border border-brand-border hover:border-amber-500/30 transition-all group"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
                      <UserCircle className="w-5 h-5 text-amber-400" />
                    </div>
                    <button
                      onClick={() => toggleFavorite(identity.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        identity.favorite
                          ? 'text-amber-400'
                          : 'text-brand-muted hover:text-amber-400 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${identity.favorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <h3 className="font-semibold text-brand-text mb-1 truncate">{identity.title}</h3>
                  {identity.fullName && (
                    <p className="text-sm text-brand-muted truncate">{identity.fullName}</p>
                  )}

                  <div className="mt-3 space-y-1.5">
                    {identity.email && (
                      <div className="flex items-center gap-2 text-xs text-brand-muted">
                        <Mail className="w-3 h-3 shrink-0" />
                        <span className="truncate">{identity.email}</span>
                      </div>
                    )}
                    {identity.phone && (
                      <div className="flex items-center gap-2 text-xs text-brand-muted">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span className="truncate">{identity.phone}</span>
                      </div>
                    )}
                    {fullAddress && (
                      <div className="flex items-center gap-2 text-xs text-brand-muted">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{fullAddress}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 mt-4 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => copyIdentityInfo(identity)}
                      className="py-1.5 px-2.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                      title="Copy identity details"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                    <button
                      onClick={() => {
                        setEditItem(identity);
                        setModalOpen(true);
                      }}
                      className="flex-1 py-1.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    <button
                      onClick={() => setDeleteTarget(identity)}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 border border-brand-border hover:border-red-500/30 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-3 text-[11px] text-brand-muted">
                    {new Date(identity.updatedAt).toLocaleDateString()}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <ItemModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialItem={editItem}
        defaultType="identity"
        isLoading={isSyncing}
      />
      <AnimatePresence>
        {deleteTarget && (
          <ConfirmDelete
            title={deleteTarget.title}
            onConfirm={handleDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
