import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
import { useToastStore, ToastType } from '../../store/useToastStore';
import { cn } from '../../utils/cn';


const icons: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 className="w-5 h-5 text-brand-accent shrink-0" />,
  error: <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />,
  warning: <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />,
  info: <Info className="w-5 h-5 text-brand-highlight shrink-0" />,
};

const styles: Record<ToastType, string> = {
  success: 'border-brand-accent/35 bg-brand-card/95 shadow-glow-brand',
  error: 'border-red-500/35 bg-brand-card/95 shadow-red-500/10',
  warning: 'border-amber-500/35 bg-brand-card/95 shadow-amber-500/10',
  info: 'border-brand-highlight/35 bg-brand-card/95 shadow-glow-purple',
};

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToastStore();

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-md w-full pointer-events-none p-4"
    >
      <AnimatePresence>
        {toasts.map((item) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={cn(
              'pointer-events-auto flex items-start gap-3 p-4 rounded-xl border backdrop-blur-md shadow-lg text-slate-100',
              styles[item.type]
            )}
          >
            {icons[item.type]}
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-semibold tracking-tight text-white">{item.title}</h4>
              {item.message && <p className="text-xs text-slate-300 mt-1 leading-normal">{item.message}</p>}
            </div>
            <button
              onClick={() => removeToast(item.id)}
              className="text-slate-400 hover:text-slate-200 transition-colors shrink-0 p-0.5 rounded focus:outline-none"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
