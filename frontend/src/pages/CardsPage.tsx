import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, CreditCard, Star, Trash2, Pencil, X, Eye, EyeOff, Copy, ShieldAlert } from 'lucide-react';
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
        <p className="text-sm text-brand-muted mt-1">This card will be permanently removed.</p>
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

const ConfirmRevealDialog: React.FC<{ title: string; onConfirm: () => void; onCancel: () => void }> = ({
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
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto mb-3" />
        <h3 className="font-semibold text-brand-text">Reveal Sensitive Card Details?</h3>
        <p className="text-sm text-brand-muted mt-1">
          Make sure nobody is looking at your screen before revealing &ldquo;{title}&rdquo;.
        </p>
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
          className="flex-1 py-2.5 rounded-xl bg-brand-accent text-brand-bg text-sm font-semibold hover:bg-brand-accentLight"
        >
          Reveal Details
        </button>
      </div>
    </motion.div>
  </motion.div>
);

const CardVisual: React.FC<{
  item: VaultItem;
  revealed: boolean;
  onRequestReveal: () => void;
  onHide: () => void;
}> = ({ item, revealed, onRequestReveal, onHide }) => {
  const digits = item.cardNumber ? item.cardNumber.replace(/\s/g, '') : '';
  const last4 = digits ? digits.slice(-4) : '****';
  const masked = `**** **** **** ${last4}`;
  const formattedFull = digits.replace(/(\d{4})(?=\d)/g, '$1 ');

  return (
    <div
      className="relative p-5 rounded-2xl overflow-hidden"
      style={{
        background: 'linear-gradient(135deg, #17221B 0%, #1D2B23 100%)',
        border: '1px solid #2B3A30',
      }}
    >
      <div className="flex items-center justify-between mb-4">
        <div className="w-8 h-6 rounded bg-brand-accent/30 border border-brand-accent/50" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent mr-8">
          {item.cardType || 'Card'}
        </span>
      </div>
      <div className="font-mono text-sm text-brand-text tracking-wider mb-3">
        {revealed && formattedFull ? formattedFull : masked}
      </div>
      <div className="flex justify-between items-end">
        <div>
          <div className="text-[11px] text-brand-muted uppercase tracking-wider">Card Holder</div>
          <div className="text-sm font-medium text-brand-text">{item.cardholderName || 'Unknown'}</div>
        </div>
        <div>
          <div className="text-[11px] text-brand-muted uppercase tracking-wider">Expires</div>
          <div className="text-sm font-medium text-brand-text">
            {item.cardExpirationMonth && item.cardExpirationYear
              ? `${item.cardExpirationMonth}/${item.cardExpirationYear}`
              : item.cardExpiry || 'MM/YY'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-brand-muted uppercase tracking-wider">CVV</div>
          <div className="text-sm font-medium text-brand-text">
            {revealed && item.cardCvv ? item.cardCvv : '***'}
          </div>
        </div>
      </div>
      <button
        onClick={revealed ? onHide : onRequestReveal}
        className="absolute top-3 right-3 p-1.5 rounded-lg bg-brand-bg/50 text-brand-muted hover:text-brand-accent transition-colors"
        title={revealed ? 'Hide card details' : 'Reveal card details'}
      >
        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};

export const CardsPage: React.FC = () => {
  const { items, saveItem, deleteItem, toggleFavorite, isSyncing } = useVaultStore();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<VaultItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultItem | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [revealPromptTarget, setRevealPromptTarget] = useState<VaultItem | null>(null);

  const cards = useMemo(() => {
    let r = items.filter((i) => i.type === 'card');
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.cardholderName?.toLowerCase().includes(q) ||
          i.cardType?.toLowerCase().includes(q)
      );
    }
    return r;
  }, [items, search]);

  const handleSave = async (data: any) => {
    await saveItem({ ...data, type: 'card' });
    setModalOpen(false);
    toast.success('Saved', 'Card encrypted and synced.');
  };
  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('Deleted', 'Card removed from vault.');
  };

  const confirmReveal = () => {
    if (!revealPromptTarget) return;
    setRevealedIds((prev) => ({ ...prev, [revealPromptTarget.id]: true }));
    setRevealPromptTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text">Credit Cards</h1>
          <p className="text-sm text-brand-muted mt-0.5">
            {cards.length} card{cards.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => {
            setEditItem(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors shadow-glow-brand shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Card
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search cards..."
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

      {cards.length === 0 ? (
        <div className="p-14 rounded-2xl bg-brand-card border border-brand-border text-center">
          <CreditCard className="w-8 h-8 text-brand-muted mx-auto mb-3" />
          <p className="text-brand-text font-medium mb-1">{search ? 'No results found' : 'No cards saved'}</p>
          <p className="text-brand-muted text-sm mb-5">Store your credit and debit card details securely.</p>
          <button
            onClick={() => {
              setEditItem(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors"
          >
            <Plus className="w-4 h-4" /> Add First Card
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <AnimatePresence>
            {cards.map((card) => (
              <motion.div
                key={card.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                whileHover={{ y: -2 }}
                className="space-y-3"
              >
                <CardVisual
                  item={card}
                  revealed={!!revealedIds[card.id]}
                  onRequestReveal={() => setRevealPromptTarget(card)}
                  onHide={() => setRevealedIds((prev) => ({ ...prev, [card.id]: false }))}
                />
                <div className="flex items-center justify-between px-1">
                  <span className="text-sm font-medium text-brand-text truncate">{card.title}</span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => toggleFavorite(card.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        card.favorite ? 'text-amber-400' : 'text-brand-muted hover:text-amber-400'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${card.favorite ? 'fill-current' : ''}`} />
                    </button>
                    {card.cardNumber && (
                      <button
                        onClick={() =>
                          copyToClipboardWithAutoClear(card.cardNumber!.replace(/\s/g, ''), 'Card number')
                        }
                        className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent transition-colors"
                        title="Copy card number"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditItem(card);
                        setModalOpen(true);
                      }}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(card)}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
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
        defaultType="card"
        isLoading={isSyncing}
      />
      <AnimatePresence>
        {revealPromptTarget && (
          <ConfirmRevealDialog
            title={revealPromptTarget.title}
            onConfirm={confirmReveal}
            onCancel={() => setRevealPromptTarget(null)}
          />
        )}
      </AnimatePresence>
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
