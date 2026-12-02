import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { VaultItem } from '../../types';

interface PasswordAgeChartProps {
  items: VaultItem[];
  nowMs?: number;
}

const AGE_COLORS = ['#43D17D', '#a3e635', '#f59e0b', '#ef4444'];

export const PasswordAgeChart: React.FC<PasswordAgeChartProps> = ({ items, nowMs }) => {
  const logins = items.filter((i) => i.type === 'login');
  const referenceNow = nowMs ?? Date.now();

  const buckets = React.useMemo(() => {
    let recent = 0; // < 90 days
    let threeToSix = 0; // 90 - 180 days
    let sixToTwelve = 0; // 180 - 365 days
    let overTwelve = 0; // > 365 days

    for (const item of logins) {
      const updatedMs = new Date(item.updatedAt || item.createdAt).getTime();
      const days = Number.isNaN(updatedMs)
        ? 0
        : Math.max(0, Math.floor((referenceNow - updatedMs) / (1000 * 60 * 60 * 24)));

      if (days < 90) recent++;
      else if (days < 180) threeToSix++;
      else if (days < 365) sixToTwelve++;
      else overTwelve++;
    }

    return [
      { name: '< 3 mo', count: recent },
      { name: '3–6 mo', count: threeToSix },
      { name: '6–12 mo', count: sixToTwelve },
      { name: '12+ mo', count: overTwelve },
    ];
  }, [logins, referenceNow]);

  if (logins.length === 0) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex flex-col items-center justify-center min-h-[220px]">
        <p className="text-brand-muted text-sm">No passwords to analyze age distribution.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h3 className="text-base font-semibold font-display text-brand-text mb-4">
        Password Age Distribution
      </h3>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={buckets} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <XAxis dataKey="name" tick={{ fill: '#8FA89B', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: '#8FA89B', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ background: '#1A2820', border: '1px solid #2B3A30', borderRadius: 8 }}
            itemStyle={{ color: '#A5E6BD' }}
          />
          <Bar dataKey="count" radius={[6, 6, 0, 0]}>
            {buckets.map((entry, idx) => (
              <Cell key={entry.name} fill={AGE_COLORS[idx]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

