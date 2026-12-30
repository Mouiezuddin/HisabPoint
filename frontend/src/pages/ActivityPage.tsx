import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ledgerService } from '../services/ledger.service';
import { formatCurrency, formatDateFull, formatTransactionTime } from '../utils/format';
import { LoadingState, ErrorState, EmptyState } from '../components/ui/LedgerComponents';
import { useIsDesktop } from '../hooks';

export function ActivityPage() {
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'credit' | 'payment'>('all');
  const [page, setPage] = useState(1);

  const { data: txnsPage, isLoading, isError, refetch } = useQuery({
    queryKey: ['all-transactions', page],
    queryFn: () => ledgerService.getAllTransactionsPage({ page }),
  });

  const transactions = txnsPage?.results;
  const totalCount = txnsPage?.count ?? transactions?.length ?? 0;
  const hasPrev = Boolean(txnsPage?.previous);
  const hasNext = Boolean(txnsPage?.next);

  if (isLoading) return <LoadingState message="Opening activity logbook…" />;
  if (isError) return <ErrorState message="Couldn't load activity history." onRetry={refetch} />;

  const filtered = transactions?.filter((t) => {
    const matchesSearch =
      t.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase());
    const matchesType = filterType === 'all' || t.type === filterType;
    return matchesSearch && matchesType;
  }) ?? [];

  return (
    <div className="space-y-5">
      {/* Header & Controls matching Screen 13 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-black font-serif text-stone-900 tracking-tight">Activity</h1>

        <div className="flex items-center gap-3">
          {/* Tabs: All | Given | Payment */}
          <div className="flex gap-1 bg-parchment-200 p-1 rounded-xl border border-parchment-300">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'all' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilterType('credit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'credit' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              Given
            </button>
            <button
              onClick={() => setFilterType('payment')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'payment' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              Payment
            </button>
          </div>

          <span className="bg-parchment-200 border border-parchment-300 text-stone-700 font-mono text-xs px-3 py-1.5 rounded-xl font-bold">
            📅 {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative">
        <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
        </svg>
        <input
          type="search"
          placeholder="Search activity by customer or item..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input pl-10 py-2.5 text-xs"
        />
      </div>

      {/* Content Area */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No activity recorded"
          description={search ? `No entries matching "${search}"` : 'Activity logbook is clean.'}
        />
      ) : (
        <div className="bg-parchment-50 rounded-2xl border-2 border-parchment-300 shadow-md overflow-hidden bg-paper-lines">
          {/* Mobile Card View (< md) — mount only on mobile */}
          {!isDesktop && (
          <div className="divide-y divide-parchment-200">
            {filtered.map((t) => {
              const isPayment = t.type === 'payment';
              return (
                <div
                  key={t.id}
                  onClick={() => navigate(`/customers/${t.customer}`)}
                  className="cv-row p-4 hover:bg-parchment-100 cursor-pointer transition-colors space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-stone-900 font-serif truncate">
                        {t.customer_name || 'Customer'}
                      </p>
                      <p className="text-xs text-stone-600 truncate mt-0.5">
                        {t.description || (isPayment ? 'Payment Received' : 'Credit Purchase')}
                      </p>
                      <div className="text-[10px] text-stone-500 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>📅 {t.transaction_date}</span>
                        {(t.transaction_time || t.created_at) && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-sans font-semibold text-stone-700 bg-parchment-200 px-1.5 py-0.5 rounded border border-parchment-300">
                            <span>🕒</span>
                            <span>{formatTransactionTime(t.transaction_time, t.created_at)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <p className={`font-black font-serif font-tabular text-base ${isPayment ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {isPayment ? '-' : '+'}₹{t.amount}
                      </p>
                      <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md ${isPayment ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {isPayment ? 'Payment' : 'Given'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}

          {/* Desktop Table View (>= md) — mount only on desktop */}
          {isDesktop && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b-2 border-parchment-300 text-stone-600 font-bold font-serif uppercase tracking-wider">
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parchment-200 font-medium">
                {filtered.map((t) => {
                  const isPayment = t.type === 'payment';
                  return (
                    <tr
                      key={t.id}
                      onClick={() => navigate(`/customers/${t.customer}`)}
                      className="hover:bg-parchment-100 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 text-stone-600 font-mono text-[11px]">
                        <div className="font-bold text-stone-900">{t.transaction_date}</div>
                        {(t.transaction_time || t.created_at) && (
                          <div className="text-[10px] text-stone-500 font-sans flex items-center gap-1 mt-0.5">
                            <span>🕒</span>
                            <span>{formatTransactionTime(t.transaction_time, t.created_at)}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-stone-900 font-serif">{t.customer_name || 'Customer'}</td>
                      <td className="py-3.5 px-4 text-stone-800">{t.description || (isPayment ? 'Payment Received' : 'Credit Purchase')}</td>
                      <td className={`py-3.5 px-4 font-bold ${isPayment ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {isPayment ? 'Received' : 'Given'}
                      </td>
                      <td className={`py-3.5 px-4 text-right font-black font-tabular text-sm ${isPayment ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {isPayment ? '-' : '+'}₹{t.amount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {(hasPrev || hasNext) && (
        <div className="flex items-center justify-between gap-3 pt-1 text-xs font-bold text-stone-700">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="btn-parchment-bevel px-4 py-2 rounded-xl disabled:opacity-40"
          >
            ← Previous
          </button>
          <span className="font-mono">
            Page {page} · {totalCount} total
          </span>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => setPage((p) => p + 1)}
            className="btn-parchment-bevel px-4 py-2 rounded-xl disabled:opacity-40"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
