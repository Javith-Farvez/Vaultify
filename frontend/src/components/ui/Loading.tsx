import React from 'react';
import { Loader2, Shield } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface LoadingProps {
  size?: 'sm' | 'md' | 'lg' | 'fullscreen';
  label?: string;
  isCryptographic?: boolean;
}

export const Loading: React.FC<LoadingProps> = ({
  size = 'md',
  label = 'Loading...',
  isCryptographic = false,
}) => {
  if (size === 'fullscreen') {
    return (
      <div className="fixed inset-0 z-50 bg-brand-bg/85 backdrop-blur-md flex flex-col items-center justify-center space-y-4">
        <div className="relative flex items-center justify-center">
          <div className="w-16 h-16 rounded-full border-2 border-brand-accent/20 border-t-brand-accent animate-spin" />
          <Shield className="w-7 h-7 text-brand-accent absolute" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-brand-text">{label}</p>
          {isCryptographic && (
            <p className="text-xs text-brand-accent/85 mt-1 font-mono">Zero-Knowledge Key Derivation in progress</p>
          )}
        </div>
      </div>
    );
  }

  const spinnerSizes = {
    sm: 'w-4 h-4',
    md: 'w-6 h-6',
    lg: 'w-10 h-10',
  };

  return (
    <div className="flex items-center justify-center gap-2.5 py-4">
      <Loader2 className={cn('animate-spin text-brand-accent', spinnerSizes[size])} />
      {label && <span className="text-xs font-medium text-brand-muted">{label}</span>}
    </div>
  );
};

