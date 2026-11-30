import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, StickyNote, Star, Trash2, Pencil, X, Copy } from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { ItemModal } from '../components/vault/ItemModal';
import { VaultItem } from '../types';
import { toast } from '../store/useToastStore';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';
import { VAULT_CATEGORIES } from '../validators/vaultSchemas';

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
        <p className="text-sm text-brand-muted mt-1">This note will be permanently removed.</p>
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

export const NotesPage: React.FC = () => {
  const { items, saveItem, deleteItem, toggleFavorite, isSyncing } = useVaultStore();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null);
  const [showFavorites, setShowFavorites] = useState(false);

  const notes = useMemo(() => {
    let r = items.filter((i) => i.type === 'note');
    if (showFavorites) r = r.filter((i) => i.favorite);
    if (categoryFilter !== 'all') r = r.filter((i) => (i.category || 'General') === categoryFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.notes?.toLowerCase().includes(q) ||
          i.category?.toLowerCase().includes(q) ||
          i.tags?.some((t) => t.toLowerCase().includes(q))
      );
    }
    return r;
  }, [items, search, showFavorites, categoryFilter]);

  const handleSave = async (data: any) => {
    await saveItem({ ...data, type: 'note' });
    setModalOpen(false);
    toast.success('Saved', 'Note encrypted and synced.');
  };
  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('Deleted', 'Note removed from vault.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text">Secure Notes</h1>
          <p className="text-sm text-brand-muted mt-0.5">
            {notes.length} note{notes.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => {
            setEditItem(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors shadow-glow-brand shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Note
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes..."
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
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter notes by category"
          className="px-3 py-2.5 rounded-xl bg-brand-card border border-brand-border text-brand-text text-xs focus:outline-none focus:border-brand-accent"
        >
          <option value="all">All Categories</option>
          {VAULT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          onClick={() => setShowFavorites(!showFavorites)}
          className={`px-4 py-2.5 rounded-xl border text-sm font-medium transition-all flex items-center gap-2 ${
            showFavorites
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              : 'bg-brand-card border-brand-border text-brand-muted hover:border-brand-accent/40'
          }`}
        >
          <Star className={`w-4 h-4 ${showFavorites ? 'fill-current' : ''}`} /> Favorites
        </button>
      </div>

      {notes.length === 0 ? (
        <div className="p-14 rounded-2xl bg-brand-card border border-brand-border text-center">
          <StickyNote className="w-8 h-8 text-brand-muted mx-auto mb-3" />
          <p className="text-brand-text font-medium mb-1">{search ? 'No results found' : 'No notes yet'}</p>
          <p className="text-brand-muted text-sm mb-5">
            Store encrypted notes, recovery keys, secrets, and more.
          </p>
          <button
            onClick={() => {
              setEditItem(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors"
          >
            <Plus className="w-4 h-4" /> Add First Note
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <AnimatePresence>
            {notes.map((note) => (
              <motion.div
                key={note.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                whileHover={{ y: -2 }}
                className="p-5 rounded-2xl bg-brand-card border border-brand-border hover:border-purple-500/30 transition-all group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20">
                    <StickyNote className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="flex items-center gap-1">
                    {note.category && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-brand-surface border border-brand-border text-brand-muted">
                        {note.category}
                      </span>
                    )}
                    <button
                      onClick={() => toggleFavorite(note.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        note.favorite
                          ? 'text-amber-400'
                          : 'text-brand-muted hover:text-amber-400 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${note.favorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </div>
                <h3 className="font-semibold text-brand-text text-sm mb-2 truncate">{note.title}</h3>
                {note.notes && (
                  <p className="text-xs text-brand-muted line-clamp-3 leading-relaxed">{note.notes}</p>
                )}
                <div className="flex gap-2 mt-4 opacity-0 group-hover:opacity-100 transition-opacity">
                  {note.notes && (
                    <button
                      onClick={() => copyToClipboardWithAutoClear(note.notes!, 'Note content')}
                      className="py-1.5 px-2.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                      title="Copy note content"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setEditItem(note);
                      setModalOpen(true);
                    }}
                    className="flex-1 py-1.5 rounded-lg text-xs text-brand-muted hover:text-brand-accent border border-brand-border hover:border-brand-accent/30 transition-all flex items-center justify-center gap-1"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    onClick={() => setDeleteTarget(note)}
                    className="p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 border border-brand-border hover:border-red-500/30 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="mt-3 text-[11px] text-brand-muted">
                  {new Date(note.updatedAt).toLocaleDateString()}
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
        defaultType="note"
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
