import React, { useState, useEffect } from 'react';
import { X, Sparkles, Star, Globe, Lock, CreditCard, FileText, UserCheck } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/Card';
import { VaultItem, VaultItemType } from '../../types';
import { PasswordGeneratorModal } from './PasswordGeneratorModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  initialItem?: VaultItem | null;
  isLoading?: boolean;
}

export const ItemModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSave,
  initialItem,
  isLoading = false,
}) => {
  const [type, setType] = useState<VaultItemType>('login');
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState('');
  const [favorite, setFavorite] = useState(false);

  // Card specific fields
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  // Identity specific fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  // Password Generator Modal State
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);

  useEffect(() => {
    if (initialItem) {
      setType(initialItem.type);
      setTitle(initialItem.title || '');
      setUsername(initialItem.username || '');
      setPassword(initialItem.password || '');
      setUrl(initialItem.url || '');
      setNotes(initialItem.notes || '');
      setTags(initialItem.tags ? initialItem.tags.join(', ') : '');
      setFavorite(initialItem.favorite || false);
      setCardholderName(initialItem.cardholderName || '');
      setCardNumber(initialItem.cardNumber || '');
      setCardExpiry(initialItem.cardExpiry || '');
      setCardCvv(initialItem.cardCvv || '');
      setFullName(initialItem.fullName || '');
      setEmail(initialItem.email || '');
      setPhone(initialItem.phone || '');
      setAddress(initialItem.address || '');
      setDateOfBirth(initialItem.dateOfBirth || '');
    } else {
      setType('login');
      setTitle('');
      setUsername('');
      setPassword('');
      setUrl('');
      setNotes('');
      setTags('');
      setFavorite(false);
      setCardholderName('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setFullName('');
      setEmail('');
      setPhone('');
      setAddress('');
      setDateOfBirth('');
    }
  }, [initialItem, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tagArray = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    await onSave({
      id: initialItem?.id,
      type,
      title: title.trim(),
      username: username.trim(),
      password,
      url: url.trim(),
      notes: notes.trim(),
      tags: tagArray,
      favorite,
      cardholderName: cardholderName.trim(),
      cardNumber: cardNumber.trim(),
      cardExpiry: cardExpiry.trim(),
      cardCvv: cardCvv.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      dateOfBirth: dateOfBirth.trim(),
    });
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-brand-bg/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <Card variant="glow" className="max-w-lg w-full max-h-[90vh] overflow-y-auto bg-brand-card border-brand-border">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base sm:text-lg text-brand-text">
              {initialItem ? 'Edit Vault Item' : 'Add New Vault Item'}
            </CardTitle>
            <button
              onClick={onClose}
              className="text-brand-muted hover:text-brand-text p-1 rounded-lg focus:outline-none"
            >
              <X className="w-5 h-5" />
            </button>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4 pt-2">
              {/* Item Type Selector */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { id: 'login', label: 'Login', icon: <Lock className="w-4 h-4" /> },
                  { id: 'card', label: 'Card', icon: <CreditCard className="w-4 h-4" /> },
                  { id: 'note', label: 'Note', icon: <FileText className="w-4 h-4" /> },
                  { id: 'identity', label: 'Identity', icon: <UserCheck className="w-4 h-4" /> },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setType(t.id as VaultItemType)}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-xs font-medium border transition-all ${
                      type === t.id
                        ? 'bg-brand-accent/15 border-brand-accent text-brand-accent'
                        : 'bg-brand-surface border-brand-border text-brand-muted hover:text-brand-text'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* Title & Favorite */}
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label="Item Title"
                    placeholder="e.g. GitHub, AWS, Chase Visa"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setFavorite(!favorite)}
                  className={`p-2.5 rounded-lg border transition-colors ${
                    favorite
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                      : 'bg-vault-900 border-vault-800 text-slate-500 hover:text-slate-300'
                  }`}
                  title={favorite ? 'Favorited' : 'Mark as favorite'}
                >
                  <Star className={`w-5 h-5 ${favorite ? 'fill-amber-400' : ''}`} />
                </button>
              </div>

              {/* Login Fields */}
              {type === 'login' && (
                <>
                  <Input
                    label="Username / Email"
                    placeholder="user@example.com"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsGeneratorOpen(true)}
                        className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium focus:outline-none"
                      >
                        <Sparkles className="w-3 h-3" />
                        Generate Password
                      </button>
                    </div>
                    <Input
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      isPasswordToggleable
                    />
                  </div>

                  <Input
                    label="Website URL"
                    type="url"
                    placeholder="https://github.com"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    leftIcon={<Globe className="w-4 h-4" />}
                  />
                </>
              )}

              {/* Payment Card Fields */}
              {type === 'card' && (
                <>
                  <Input
                    label="Cardholder Name"
                    placeholder="JOHN DOE"
                    value={cardholderName}
                    onChange={(e) => setCardholderName(e.target.value)}
                  />

                  <Input
                    label="Card Number"
                    placeholder="•••• •••• •••• ••••"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Expiry (MM/YY)"
                      placeholder="12/28"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                    />
                    <Input
                      label="Security Code (CVV)"
                      placeholder="•••"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value)}
                      isPasswordToggleable
                    />
                  </div>
                </>
              )}

              {/* Identity Fields */}
              {type === 'identity' && (
                <>
                  <Input
                    label="Full Name"
                    placeholder="Alice Johnson"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Email"
                      type="email"
                      placeholder="alice@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <Input
                      label="Phone"
                      placeholder="+1 (555) 123-4567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <Input
                    label="Address"
                    placeholder="123 Privacy Ave, San Francisco, CA"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  <Input
                    label="Date of Birth"
                    placeholder="YYYY-MM-DD"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                </>
              )}

              {/* Secure Notes */}
              <div className="space-y-1.5 text-left">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Secure Notes
                </label>
                <textarea
                  rows={3}
                  placeholder="Encrypted notes, recovery codes, or private details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-vault-900 border border-vault-800 text-slate-100 placeholder-slate-500 rounded-lg text-sm p-3 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 resize-y"
                />
              </div>

              {/* Tags */}
              <Input
                label="Tags (Comma Separated)"
                placeholder="work, production, finance"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                helperText="Organize items with custom searchable tags."
              />
            </CardContent>

            <CardFooter className="flex justify-between gap-3 pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" isLoading={isLoading}>
                {initialItem ? 'Save Changes' : 'Encrypt & Save Item'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>

      {/* Embedded Password Generator Tool */}
      <PasswordGeneratorModal
        isOpen={isGeneratorOpen}
        onClose={() => setIsGeneratorOpen(false)}
        onSelectPassword={(pwd) => setPassword(pwd)}
      />
    </>
  );
};

