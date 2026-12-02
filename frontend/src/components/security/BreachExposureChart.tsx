import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { VaultBreachSummary } from '../../lib/security/breachMonitor';
import { VaultItem } from '../../types';

interface BreachExposureChartProps {
  breachSummary: VaultBreachSummary | null;
  items: VaultItem[];
}

export const BreachExposureChart: React.FC<BreachExposureChartProps> = ({
  breachSummary,
  items,
}) => {
  const totalLogins = items.filter((i) => i.type === 'login' && i.password).length;

  const data = React.useMemo(() => {
    if (!breachSummary) {
      return [{ name: 'Not Checked', value: totalLogins }];
    }
    return [
      { name: 'Exposed', value: breachSummary.exposedCount },
      { name: 'Not Found', value: breachSummary.safeCount },
      { name: 'Error', value: breachSummary.errorCount },
    ].filter((d) => d.value > 0);
  }, [breachSummary, totalLogins]);

  const COLORS: Record<string, string> = {
    Exposed: '#ef4444',
    'Not Found': '#43D17D',
    Error: '#f59e0b',
    'Not Checked': '#6b7280',
  };

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h3 className="text-base font-semibold font-display text-brand-text mb-1">
        Breach Exposure
      </h3>
      {!breachSummary && (
        <p className="text-xs text-amber-400 mb-3">
          ⚠ Run a breach scan. Unchecked passwords are <strong>not</strong> confirmed safe.
        </p>
      )}
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={80}
            paddingAngle={3}
            dataKey="value"
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={COLORS[entry.name] ?? '#6b7280'} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ background: '#1A2820', border: '1px solid #2B3A30', borderRadius: 8 }}
            itemStyle={{ color: '#A5E6BD' }}
          />
          <Legend
            formatter={(value) => (
              <span style={{ color: '#A5E6BD', fontSize: 12 }}>{value}</span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
      {breachSummary && (
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs text-brand-muted">
          <div>
            <div className="text-red-400 font-bold text-lg">{breachSummary.exposedCount}</div>
            Exposed
          </div>
          <div>
            <div className="text-emerald-400 font-bold text-lg">{breachSummary.safeCount}</div>
            Not Found
          </div>
          <div>
            <div className="text-amber-400 font-bold text-lg">{breachSummary.errorCount}</div>
            Error
          </div>
        </div>
      )}
    </div>
  );
};

