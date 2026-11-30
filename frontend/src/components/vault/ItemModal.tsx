import React, { useState, useEffect } from 'react';
import { X, Sparkles, Star, Globe, Lock, CreditCard, FileText, UserCheck, AlertCircle } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/Card';
import { VaultItem, VaultItemType } from '../../types';
import { PasswordGeneratorModal } from './PasswordGeneratorModal';
import {
  VAULT_CATEGORIES,
  CARD_BRANDS,
  passwordEntrySchema,
  noteEntrySchema,
  identityEntrySchema,
  cardEntrySchema,
} from '../../validators/vaultSchemas';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  initialItem?: VaultItem | null;
  defaultType?: VaultItemType;
  isLoading?: boolean;
}

export const ItemModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSave,
  initialItem,
  defaultType = 'login',
  isLoading = false,
}) => {
  const [type, setType] = useState<VaultItemType>(defaultType);
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState<string>('General');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState('');
  const [favorite, setFavorite] = useState(false);

  // Card specific fields
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpirationMonth, setCardExpirationMonth] = useState('01');
  const [cardExpirationYear, setCardExpirationYear] = useState('28');
  const [cardCvv, setCardCvv] = useState('');
  const [cardType, setCardType] = useState('Visa');

  // Identity specific fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);

  useEffect(() => {
    setValidationError(null);
    if (initialItem) {
      setType(initialItem.type);
      setTitle(initialItem.title || '');
      setUsername(initialItem.username || '');
      setEmail(initialItem.email || '');
      setPassword(initialItem.password || '');
      setUrl(initialItem.url || '');
      setCategory(initialItem.category || 'General');
      setNotes(initialItem.notes || '');
      setTags(initialItem.tags ? initialItem.tags.join(', ') : '');
      setFavorite(initialItem.favorite || false);

      setCardholderName(initialItem.cardholderName || '');
      setCardNumber(initialItem.cardNumber || '');
      const [mm = '01', yy = '28'] = (initialItem.cardExpiry || '01/28').split('/');
      setCardExpirationMonth(initialItem.cardExpirationMonth || mm.padStart(2, '0'));
      setCardExpirationYear(initialItem.cardExpirationYear || yy);
      setCardCvv(initialItem.cardCvv || '');
      setCardType(initialItem.cardType || 'Visa');

      setFullName(initialItem.fullName || '');
      setPhone(initialItem.phone || '');
      setAddress(initialItem.address || '');
      setCity(initialItem.city || '');
      setState(initialItem.state || '');
      setPostalCode(initialItem.postalCode || '');
      setCountry(initialItem.country || '');
      setDateOfBirth(initialItem.dateOfBirth || '');
    } else {
      setType(defaultType);
      setTitle('');
      setUsername('');
      setEmail('');
      setPassword('');
      setUrl('');
      setCategory('General');
      setNotes('');
      setTags('');
      setFavorite(false);
      setCardholderName('');
      setCardNumber('');
      setCardExpirationMonth('01');
      setCardExpirationYear('28');
      setCardCvv('');
      setCardType('Visa');
      setFullName('');
      setPhone('');
      setAddress('');
      setCity('');
      setState('');
      setPostalCode('');
      setCountry('');
      setDateOfBirth('');
    }
  }, [initialItem, defaultType, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const tagArray = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const testId = initialItem?.id || crypto.randomUUID();
    const now = new Date().toISOString();

    if (type === 'login') {
      const check = passwordEntrySchema.safeParse({
        id: testId,
        websiteName: title.trim(),
        websiteUrl: url.trim() || undefined,
        username: username.trim() || undefined,
        email: email.trim() || undefined,
        password,
        category,
        notes: notes.trim() || undefined,
        tags: tagArray,
        favorite,
        createdAt: now,
        updatedAt: now,
      });
      if (!check.success) {
        setValidationError(check.error.issues[0]?.message || 'Invalid password entry.');
        return;
      }
    } else if (type === 'note') {
      const check = noteEntrySchema.safeParse({
        id: testId,
        title: title.trim(),
        content: notes.trim(),
        category,
        tags: tagArray,
        favorite,
        createdAt: now,
        updatedAt: now,
      });
      if (!check.success) {
        setValidationError(check.error.issues[0]?.message || 'Invalid note entry.');
        return;
      }
    } else if (type === 'identity') {
      const check = identityEntrySchema.safeParse({
        id: testId,
        title: title.trim(),
        fullName: fullName.trim(),
        dateOfBirth: dateOfBirth.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        country: country.trim() || undefined,
        category,
        notes: notes.trim() || undefined,
        favorite,
        createdAt: now,
        updatedAt: now,
      });
      if (!check.success) {
        setValidationError(check.error.issues[0]?.message || 'Invalid identity entry.');
        return;
      }
    } else if (type === 'card') {
      const check = cardEntrySchema.safeParse({
        id: testId,
        title: title.trim(),
        cardholderName: cardholderName.trim(),
        cardNumber: cardNumber.trim(),
        expirationMonth: cardExpirationMonth.trim().padStart(2, '0'),
        expirationYear: cardExpirationYear.trim(),
        cvv: cardCvv.trim() || undefined,
        cardType,
        category,
        notes: notes.trim() || undefined,
        favorite,
        createdAt: now,
        updatedAt: now,
      });
      if (!check.success) {
        setValidationError(check.error.issues[0]?.message || 'Invalid card entry.');
        return;
      }
    }

    await onSave({
      id: initialItem?.id,
      type,
      title: title.trim(),
      username: username.trim() || undefined,
      email: email.trim() || undefined,
      password,
      url: url.trim() || undefined,
      category,
      notes: notes.trim() || undefined,
      tags: tagArray,
      favorite,
      cardholderName: cardholderName.trim() || undefined,
      cardNumber: cardNumber.replace(/\s+/g, '').trim() || undefined,
      cardExpiry: `${cardExpirationMonth.padStart(2, '0')}/${cardExpirationYear}`,
      cardExpirationMonth: cardExpirationMonth.padStart(2, '0'),
      cardExpirationYear,
      cardCvv: cardCvv.trim() || undefined,
      cardType,
      fullName: fullName.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      city: city.trim() || undefined,
      state: state.trim() || undefined,
      postalCode: postalCode.trim() || undefined,
      country: country.trim() || undefined,
      dateOfBirth: dateOfBirth.trim() || undefined,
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
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4 pt-2">
              {validationError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {/* Item Type Selector */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { id: 'login', label: 'Password', icon: <Lock className="w-4 h-4" /> },
                  { id: 'note', label: 'Note', icon: <FileText className="w-4 h-4" /> },
                  { id: 'identity', label: 'Identity', icon: <UserCheck className="w-4 h-4" /> },
                  { id: 'card', label: 'Card', icon: <CreditCard className="w-4 h-4" /> },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setType(t.id as VaultItemType);
                      setValidationError(null);
                    }}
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
                    label={type === 'login' ? 'Website / Service Name' : 'Item Title'}
                    placeholder={type === 'login' ? 'e.g. GitHub, AWS, Gmail' : 'e.g. Personal Card, Passport'}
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
                      : 'bg-brand-surface border-brand-border text-brand-muted hover:text-brand-text'
                  }`}
                  title={favorite ? 'Favorited' : 'Mark as favorite'}
                >
                  <Star className={`w-5 h-5 ${favorite ? 'fill-amber-400' : ''}`} />
                </button>
              </div>

              {/* Category */}
              <div className="space-y-1.5 text-left">
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-brand-surface border border-brand-border text-brand-text rounded-lg text-sm px-3 py-2 focus:outline-none focus:border-brand-accent"
                >
                  {VAULT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              {/* Login / Password Fields */}
              {type === 'login' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Username"
                      placeholder="alice_dev"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                    <Input
                      label="Email"
                      type="email"
                      placeholder="alice@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsGeneratorOpen(true)}
                        className="text-[11px] text-brand-accent hover:text-brand-accentLight flex items-center gap-1 font-medium focus:outline-none"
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
                      required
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Cardholder Name"
                      placeholder="JOHN DOE"
                      value={cardholderName}
                      onChange={(e) => setCardholderName(e.target.value)}
                      required
                    />
                    <div className="space-y-1.5 text-left">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
                        Card Type
                      </label>
                      <select
                        value={cardType}
                        onChange={(e) => setCardType(e.target.value)}
                        className="w-full bg-brand-surface border border-brand-border text-brand-text rounded-lg text-sm px-3 py-2 focus:outline-none focus:border-brand-accent"
                      >
                        {CARD_BRANDS.map((brand) => (
                          <option key={brand} value={brand}>
                            {brand}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <Input
                    label="Card Number"
                    placeholder="4242 4242 4242 4242"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    required
                  />

                  <div className="grid grid-cols-3 gap-3">
                    <Input
                      label="Exp. Month (MM)"
                      placeholder="08"
                      maxLength={2}
                      value={cardExpirationMonth}
                      onChange={(e) => setCardExpirationMonth(e.target.value)}
                      required
                    />
                    <Input
                      label="Exp. Year (YY)"
                      placeholder="28"
                      maxLength={4}
                      value={cardExpirationYear}
                      onChange={(e) => setCardExpirationYear(e.target.value)}
                      required
                    />
                    <Input
                      label="CVV"
                      placeholder="•••"
                      maxLength={4}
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
                    required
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
                    label="Street Address"
                    placeholder="123 Privacy Ave"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="City"
                      placeholder="San Francisco"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                    <Input
                      label="State / Province"
                      placeholder="CA"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Postal Code"
                      placeholder="94107"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                    />
                    <Input
                      label="Country"
                      placeholder="United States"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                    />
                  </div>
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
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
                  {type === 'note' ? 'Note Content *' : 'Secure Notes'}
                </label>
                <textarea
                  rows={type === 'note' ? 5 : 3}
                  placeholder="Encrypted notes, recovery codes, or private details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  required={type === 'note'}
                  className="w-full bg-brand-surface border border-brand-border text-brand-text placeholder-brand-muted/50 rounded-lg text-sm p-3 focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent resize-y"
                />
              </div>

              {/* Tags (Login & Note) */}
              {(type === 'login' || type === 'note') && (
                <Input
                  label="Tags (Comma Separated)"
                  placeholder="work, production, finance"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  helperText="Organize items with custom searchable tags."
                />
              )}
            </CardContent>

            <CardFooter className="flex justify-between gap-3 pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" isLoading={isLoading}>
                {initialItem ? 'Save & Re-Encrypt' : 'Encrypt & Save Item'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>

      <PasswordGeneratorModal
        isOpen={isGeneratorOpen}
        onClose={() => setIsGeneratorOpen(false)}
        onSelectPassword={(pwd) => setPassword(pwd)}
      />
    </>
  );
};
