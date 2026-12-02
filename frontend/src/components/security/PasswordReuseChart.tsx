import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { PasswordHealthReport } from '../../lib/security/passwordHealth';
import { VaultItem } from '../../types';

interface PasswordReuseChartProps {
  health: PasswordHealthReport | null;
  items: VaultItem[];
}

export const PasswordReuseChart: React.FC<PasswordReuseChartProps> = ({ health, items }) => {
  const totalLogins = items.filter((i) => i.type === 'login').length;

  const unique = health ? totalLogins - health.reusedItemCount : 0;
  const reused = health?.reusedItemCount ?? 0;

  const data = [
    { name: 'Unique', value: unique },
    { name: 'Reused', value: reused },
  ].filter((d) => d.value > 0);

  const COLORS = ['#43D17D', '#ef4444'];

  if (!health || totalLogins === 0) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex flex-col items-center justify-center min-h-[220px]">
        <p className="text-brand-muted text-sm">No passwords to analyze.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h3 className="text-base font-semibold font-display text-brand-text mb-4">
        Password Reuse Analysis
      </h3>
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
            {data.map((entry, idx) => (
              <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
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
      <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs text-brand-muted">
        <div>
          <div className="text-emerald-400 font-bold text-lg">{unique}</div>
          Unique
        </div>
        <div>
          <div className="text-red-400 font-bold text-lg">{reused}</div>
          Reused
        </div>
      </div>
    </div>
  );
};

