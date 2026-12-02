import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { PasswordHealthReport, evaluatePasswordStrength } from '../../lib/security/passwordHealth';
import { VaultItem } from '../../types';

interface PasswordHealthChartProps {
  health: PasswordHealthReport | null;
  items: VaultItem[];
}

const STRENGTH_COLORS = {
  Strong: '#43D17D',
  Medium: '#f59e0b',
  Weak: '#ef4444',
};

export const PasswordHealthChart: React.FC<PasswordHealthChartProps> = ({ health, items }) => {
  const logins = items.filter((i) => i.type === 'login');

  const stats = React.useMemo(() => {
    let strong = 0;
    let medium = 0;
    let weak = 0;
    for (const item of logins) {
      const pw = item.password || '';
      const { score } = evaluatePasswordStrength(pw);
      if (score >= 75) strong++;
      else if (score >= 45) medium++;
      else weak++;
    }
    return [
      { name: 'Strong', value: strong },
      { name: 'Medium', value: medium },
      { name: 'Weak', value: weak },
    ].filter((d) => d.value > 0);
  }, [logins]);

  if (!health || logins.length === 0) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex flex-col items-center justify-center min-h-[220px]">
        <p className="text-brand-muted text-sm">No passwords to analyze.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h3 className="text-base font-semibold font-display text-brand-text mb-4">
        Password Strength Distribution
      </h3>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={stats}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={80}
            paddingAngle={3}
            dataKey="value"
          >
            {stats.map((entry) => (
              <Cell
                key={entry.name}
                fill={STRENGTH_COLORS[entry.name as keyof typeof STRENGTH_COLORS]}
              />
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
      <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs text-brand-muted">
        <div>
          <div className="text-emerald-400 font-bold text-lg">
            {stats.find((s) => s.name === 'Strong')?.value ?? 0}
          </div>
          Strong
        </div>
        <div>
          <div className="text-amber-400 font-bold text-lg">
            {stats.find((s) => s.name === 'Medium')?.value ?? 0}
          </div>
          Medium
        </div>
        <div>
          <div className="text-red-400 font-bold text-lg">
            {stats.find((s) => s.name === 'Weak')?.value ?? 0}
          </div>
          Weak
        </div>
      </div>
    </div>
  );
};

