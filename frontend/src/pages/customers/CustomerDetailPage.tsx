import React, { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Customer, CustomerListItem, Transaction } from '../../types';
import { customerService } from '../../services/customer.service';
import { ledgerService } from '../../services/ledger.service';
import { useAuth } from '../../features/auth/AuthContext';
import { useIsDesktop } from '../../hooks';
import { LoadingState, ErrorState, EmptyState } from '../../components/ui/LedgerComponents';
import { ConfirmDialog } from '../../components/ui/Modal';
import { showToast } from '../../components/ui/Toast';
import { formatCurrency, formatTransactionTime, getErrorMessage } from '../../utils/format';
import { authService } from '../../services/auth.service';
import {
  saveCustomerLocal,
  getCustomerLocal,
  saveTransactionsLocal,
  getTransactionsLocal,
} from '../../features/offline/indexedDb';

const QuickTransactionModal = lazy(() =>
  import('../../components/ui/QuickTransactionModal').then((m) => ({ default: m.QuickTransactionModal }))
);
const WhatsAppReminderModal = lazy(() =>
  import('../../components/ui/WhatsAppReminderModal').then((m) => ({ default: m.WhatsAppReminderModal }))
);
const SendTransactionBillModal = lazy(() =>
  import('../../components/ui/SendTransactionBillModal').then((m) => ({ default: m.SendTransactionBillModal }))
);
const GenerateBillPeriodModal = lazy(() =>
  import('../../components/billing/GenerateBillPeriodModal').then((m) => ({ default: m.GenerateBillPeriodModal }))
);
const UpiQrModal = lazy(() =>
  import('../../components/ui/UpiQrModal').then((m) => ({ default: m.UpiQrModal }))
);

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isDesktop = useIsDesktop();

  const [filterType, setFilterType] = useState<'all' | 'credit' | 'payment'>('all');
  const [quickTxnModal, setQuickTxnModal] = useState<{ open: boolean; type?: 'credit' | 'payment' }>({ open: false });
  const [showArchive, setShowArchive] = useState(false);
  const [reversingTxn, setReversingTxn] = useState<Transaction | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showBillModal, setShowBillModal] = useState(false);
  const [showBillPeriodModal, setShowBillPeriodModal] = useState(false);
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [cachedTxns, setCachedTxns] = useState<Transaction[] | undefined>(undefined);

  // Lazy-fetch business profile only when a modal that prints/displays it is opened
  const { data: business } = useQuery({
    queryKey: ['business-profile'],
    queryFn: authService.getBusinessProfile,
    staleTime: 1000 * 60 * 30,
    enabled: showBillModal || showUpiModal,
  });

  // Immediately hydrate cached transactions from IndexedDB so Android never blocks on a blank spinner
  useEffect(() => {
    if (!id) return;
    setCachedTxns(undefined);
    let cancelled = false;
    getTransactionsLocal(id)
      .then((local) => {
        if (!cancelled && local && local.length > 0) {
          setCachedTxns(local);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  const {
    data: customer,
    isLoading: loadingCustomer,
    isError: customerError,
    refetch: refetchCustomer,
  } = useQuery<Customer>({
    queryKey: ['customer', id],
    queryFn: async () => {
      try {
        const res = await customerService.get(id!);
        void saveCustomerLocal(res);
        return res;
      } catch (err) {
        const local = await getCustomerLocal(id!);
        if (local) return local;
        throw err;
      }
    },
    placeholderData: (): Customer | undefined => {
      const list = queryClient.getQueryData<CustomerListItem[]>(['customers', '']);
      const match = list?.find((c) => c.id === id);
      if (!match) return undefined;
      return {
        id: match.id,
        name: match.name,
        phone: match.phone,
        address: match.address || '',
        notes: '',
        status: match.status,
        balance: match.balance,
        balance_status: match.balance_status,
        created_at: '',
        updated_at: '',
      };
    },
    staleTime: 1000 * 30,
    enabled: !!id,
  });

  const {
    data: transactions,
    isLoading: loadingTxns,
    isFetching: fetchingTxns,
    isError: txnsError,
  } = useQuery<Transaction[]>({
    queryKey: ['transactions', id],
    queryFn: async () => {
      try {
        const res = await ledgerService.getTransactions(id!);
        void saveTransactionsLocal(res);
        return res;
      } catch (err) {
        const local = await getTransactionsLocal(id!);
        if (local && local.length > 0) return local;
        throw err;
      }
    },
    placeholderData: cachedTxns,
    staleTime: 1000 * 30,
    enabled: !!id,
  });

  const archiveMutation = useMutation({
    mutationFn: () => customerService.archive(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast(`${customer?.name} archived.`, 'success');
      navigate('/customers', { replace: true });
    },
    onError: (err) => showToast(getErrorMessage(err), 'error'),
  });

  const reverseTxnMutation = useMutation({
    mutationFn: (txnId: string) => ledgerService.reverseTransaction(txnId),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['transactions', id] });
      queryClient.invalidateQueries({ queryKey: ['customer', id] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      try {
        localStorage.removeItem('hisab_customers_cache');
        localStorage.removeItem('hisab_dashboard_cache');
      } catch {}
      showToast(result.message || 'Transaction reversed with audit trail.', 'success');
      setReversingTxn(null);
    },
    onError: (err) => {
      showToast(getErrorMessage(err), 'error');
      setReversingTxn(null);
    },
  });

  const displayedTxns = transactions ?? cachedTxns;
  const filteredTxns = useMemo(() => {
    if (!displayedTxns) return [];
    if (filterType === 'credit') return displayedTxns.filter((t: Transaction) => t.type === 'credit');
    if (filterType === 'payment') return displayedTxns.filter((t: Transaction) => t.type === 'payment');
    return displayedTxns;
  }, [displayedTxns, filterType]);

  if (loadingCustomer && !customer) return <LoadingState message="Opening customer ledger page…" />;
  if (customerError && !customer) return <ErrorState message="Customer not found." onRetry={refetchCustomer} />;
  if (!customer) return <ErrorState message="Customer not found." onRetry={refetchCustomer} />;

  const isDue = customer.balance_status === 'due';

  return (
    <div className="space-y-6">
      {/* Navigation Header matching Screen 8 */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate('/customers')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 hover:text-stone-900"
        >
          <span>←</span>
          <span>Back</span>
        </button>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(`/customers/${id}/edit`)}
            className="text-xs font-bold text-stone-600 hover:underline"
          >
            Edit Customer
          </button>
          <button
            onClick={() => setShowArchive(true)}
            className="text-xs font-bold text-amber-800 hover:text-amber-950 hover:underline flex items-center gap-1"
            id="btn-archive-customer-top"
          >
            <span>📦</span>
            <span>Archive</span>
          </button>
        </div>
      </div>

      {/* Customer Header Info & Balance Card */}
      <div className="bg-parchment-50 rounded-2xl p-6 border-2 border-parchment-300 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-black font-serif text-stone-900 tracking-tight flex items-center gap-2">
                <span>{customer.name}</span>
                {customer.id.startsWith('temp-') && (
                  <span className="text-xs font-sans font-bold bg-amber-200 text-amber-900 px-2 py-0.5 rounded-md border border-amber-300">
                    Offline (Pending Sync)
                  </span>
                )}
              </h1>
              <button
                onClick={() => navigate(`/customers/${id}/edit`)}
                className="bg-parchment-200 hover:bg-parchment-300 text-stone-800 text-xs font-bold px-3 py-1 rounded-xl border border-parchment-300 shadow-xs flex items-center gap-1 cursor-pointer transition-colors"
                title="Edit Customer Details"
                id="btn-edit-customer-header"
              >
                <span>✏️ Edit Details</span>
              </button>
            </div>
            <p className="text-xs font-mono text-stone-600 mt-0.5">📞 {customer.phone || 'No phone number'}</p>
            {customer.address && <p className="text-xs text-stone-500 mt-0.5">📍 {customer.address}</p>}
          </div>

          <div className="flex flex-col sm:items-end">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 font-serif">CURRENT BALANCE</span>
            <div className="flex items-center gap-2">
              <span className="text-3xl font-black font-serif text-rose-800 font-tabular">
                ₹{customer.balance}
              </span>
              <span className={isDue ? 'badge-due' : 'badge-settled'}>
                {isDue ? 'Due' : 'Settled'}
              </span>
            </div>
          </div>
        </div>

        {/* Quick Tools & Action Buttons Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-parchment-300">
          {/* Secondary Utilities */}
          <div className="flex flex-wrap items-center gap-2 order-2 sm:order-1">
            <button
              onClick={() => setShowBillModal(true)}
              className="flex-1 sm:flex-none bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black px-3.5 py-2 rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              id="btn-customer-statement"
              title="View or share Customer Khata Statement via WhatsApp or Print"
            >
              <span>📋 Khata Statement</span>
            </button>
            <button
              onClick={() => setShowUpiModal(true)}
              className="flex-1 sm:flex-none bg-parchment-200 hover:bg-parchment-300 text-stone-800 text-xs font-bold px-3.5 py-2 rounded-xl border border-parchment-300 shadow-xs flex items-center justify-center gap-1.5 transition-transform active:scale-95"
            >
              <span>💳 UPI QR</span>
            </button>
            <button
              onClick={() => setShowBillPeriodModal(true)}
              className="flex-1 sm:flex-none bg-forest-800 hover:bg-forest-900 text-white text-xs font-black px-3.5 py-2 rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              id="btn-generate-bill-customer"
              title="Generate a proper customer-facing itemized invoice / bill for selected days"
            >
              <span>🧾 Generate Bill</span>
            </button>
            <button
              onClick={() => navigate(`/customers/${id}/edit`)}
              className="bg-parchment-200 hover:bg-parchment-300 text-stone-800 text-xs font-bold px-3 py-2 rounded-xl border border-parchment-300 shadow-xs flex items-center justify-center gap-1"
              title="Edit Details"
            >
              <span>✏️</span>
            </button>
            <button
              onClick={() => setShowArchive(true)}
              className="bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold px-3 py-2 rounded-xl border border-amber-200 shadow-xs flex items-center justify-center gap-1 transition-colors"
              title="Archive Customer"
              id="btn-archive-customer-action"
            >
              <span>📦</span>
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>

          {/* Primary Transaction Actions (Touch-reachable) */}
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto order-1 sm:order-2">
            <button
              onClick={() => setQuickTxnModal({ open: true, type: 'credit' })}
              className="bg-rose-800 hover:bg-rose-900 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-md flex items-center justify-center gap-1 transition-transform active:scale-95"
              id="btn-add-given"
            >
              <span>+ Given</span>
            </button>
            <button
              onClick={() => setQuickTxnModal({ open: true, type: 'payment' })}
              className="btn-forest text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-md flex items-center justify-center gap-1 transition-transform active:scale-95"
              id="btn-add-payment"
            >
              <span>Payment</span>
            </button>
          </div>
        </div>
      </div>

      {/* Transaction History Section */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-black font-serif text-stone-900">Transaction History</h2>
            {fetchingTxns && displayedTxns && displayedTxns.length > 0 && (
              <span className="text-[10px] font-bold text-stone-500 animate-pulse">Syncing…</span>
            )}
            <button
              onClick={() => setShowBillModal(true)}
              className="bg-parchment-200 hover:bg-parchment-300 text-stone-800 text-xs font-bold px-2.5 py-1 rounded-xl border border-parchment-300 shadow-xs flex items-center gap-1 cursor-pointer transition-colors"
              title="Share or Print this transaction history as a Khata Statement"
              id="btn-share-history-statement"
            >
              <span>📋 Statement</span>
            </button>
          </div>

          {/* Type Filter Pills */}
          <div className="flex gap-1 bg-parchment-200 p-1 rounded-xl border border-parchment-300">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                filterType === 'all' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilterType('credit')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                filterType === 'credit' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              Given
            </button>
            <button
              onClick={() => setFilterType('payment')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                filterType === 'payment' ? 'bg-forest-900 text-gold-300 shadow-sm' : 'text-stone-700'
              }`}
            >
              Payment
            </button>
          </div>
        </div>

        {loadingTxns && !displayedTxns && <LoadingState message="Loading transactions…" />}
        {txnsError && !displayedTxns && <ErrorState message="Couldn't load transaction history." />}

        {(!loadingTxns || !!displayedTxns) && (!txnsError || !!displayedTxns) && (
          filteredTxns.length === 0 ? (
            <EmptyState
              title="No entries found"
              description={`No transactions recorded for ${customer.name}.`}
            />
          ) : (
            <div className="bg-parchment-50 rounded-2xl border-2 border-parchment-300 shadow-md overflow-hidden bg-paper-lines">
              {/* Mobile Cards for Transactions (< md) — mount only on mobile to halve Android DOM nodes */}
              {!isDesktop && (
              <div className="divide-y divide-parchment-200">
                {filteredTxns.map((t: Transaction) => {
                  const isCredit = t.type === 'credit';
                  return (
                    <div
                      key={t.id}
                      onClick={() => navigate(`/transactions/${t.id}`)}
                      className="cv-row p-4 hover:bg-parchment-100 cursor-pointer transition-colors space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-sm text-stone-900 font-serif flex items-center gap-1.5">
                            <span>{t.description || (isCredit ? 'Credit Given' : 'Payment Received')}</span>
                            {t.id.startsWith('temp-') && (
                              <span className="text-[9px] font-sans font-bold bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded border border-amber-300">
                                Offline
                              </span>
                            )}
                          </p>
                          <div className="text-[11px] text-stone-500 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>📅 {t.transaction_date}</span>
                            {(t.transaction_time || t.created_at) && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-stone-700 bg-parchment-200 px-1.5 py-0.5 rounded border border-parchment-300">
                                <span>🕒</span>
                                <span>{formatTransactionTime(t.transaction_time, t.created_at)}</span>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0 flex items-center gap-2">
                          <div>
                            <p className={`font-black font-serif font-tabular text-base ${isCredit ? 'text-rose-800' : 'text-emerald-800'}`}>
                              {isCredit ? '+' : '-'}₹{t.amount}
                            </p>
                            <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md ${isCredit ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              {isCredit ? 'Given' : 'Received'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {isCredit && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/invoices/new?customer=${customer.id}&transaction=${t.id}&date=${t.transaction_date}`);
                                }}
                                className="px-2 py-1 text-forest-900 bg-forest-50 hover:bg-forest-100 rounded-lg transition-colors text-[11px] font-bold border border-forest-200 flex items-center gap-0.5"
                                title="Generate Bill for this credit entry"
                              >
                                <span>🧾</span>
                                <span>Bill</span>
                              </button>
                            )}
                            {!t.is_reversed && t.type !== 'reversal' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReversingTxn(t);
                                }}
                                className="p-1.5 text-stone-500 hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors ml-1"
                                title="Reverse transaction (keep audit trail)"
                              >
                                <span className="text-xs font-bold">↺</span>
                              </button>
                            )}
                          </div>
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
                      <th className="py-3 px-4">Details</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Balance</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-parchment-200 font-medium">
                    {filteredTxns.map((t: Transaction) => {
                      const isCredit = t.type === 'credit';
                      return (
                        <tr
                          key={t.id}
                          onClick={() => navigate(`/transactions/${t.id}`)}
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
                          <td className="py-3.5 px-4 font-bold text-stone-900 font-serif">{t.description || (isCredit ? 'Credit Entry' : 'Payment')}</td>
                          <td className={`py-3.5 px-4 font-bold ${isCredit ? 'text-rose-800' : 'text-emerald-800'}`}>
                            {isCredit ? 'Given' : 'Received'}
                          </td>
                          <td className={`py-3.5 px-4 text-right font-black font-serif font-tabular ${isCredit ? 'text-rose-800' : 'text-emerald-800'}`}>
                            {isCredit ? '+' : '-'}₹{t.amount}
                          </td>
                          <td className="py-3.5 px-4 text-right font-black font-serif font-tabular text-rose-800">₹{customer.balance}</td>
                          <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1.5">
                              {isCredit && (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/invoices/new?customer=${customer.id}&transaction=${t.id}&date=${t.transaction_date}`)}
                                  className="px-2 py-1 text-forest-900 bg-forest-50 hover:bg-forest-100 rounded-lg transition-colors text-xs font-bold border border-forest-200 flex items-center gap-1"
                                  title="Generate Bill for this credit entry"
                                >
                                  <span>🧾</span>
                                  <span>Bill</span>
                                </button>
                              )}
                              {!t.is_reversed && t.type !== 'reversal' && (
                                <button
                                  type="button"
                                  onClick={() => setReversingTxn(t)}
                                  className="p-1.5 text-stone-500 hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors"
                                  title="Reverse transaction (keep audit trail)"
                                >
                                  <span className="text-sm font-bold">↺</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          )
        )}
      </div>

      {/* Quick Transaction Modal (lazy & mounted only when opened) */}
      {quickTxnModal.open && (
        <Suspense fallback={null}>
          <QuickTransactionModal
            key={`${id}-${quickTxnModal.type || 'credit'}-${quickTxnModal.open}`}
            isOpen={quickTxnModal.open}
            onClose={() => setQuickTxnModal({ open: false })}
            defaultCustomerId={id}
            defaultType={quickTxnModal.type}
          />
        </Suspense>
      )}

      {/* WhatsApp Payment Reminder Modal (lazy & mounted only when opened) */}
      {showWhatsAppModal && (
        <Suspense fallback={null}>
          <WhatsAppReminderModal
            isOpen={showWhatsAppModal}
            onClose={() => setShowWhatsAppModal(false)}
            customerName={customer.name}
            customerPhone={customer.phone}
            dueAmount={customer.balance}
            shopName={user?.name || 'HisabPoint Ledger'}
          />
        </Suspense>
      )}

      {/* Send Transaction History as Bill Modal (lazy & mounted only when opened) */}
      {showBillModal && (
        <Suspense fallback={null}>
          <SendTransactionBillModal
            isOpen={showBillModal}
            onClose={() => setShowBillModal(false)}
            customer={customer}
            transactions={displayedTxns || []}
            shopName={user?.name || 'HisabPoint Ledger'}
            business={business}
          />
        </Suspense>
      )}

      {/* Bill Period & Days Selector Modal (lazy & mounted only when opened) */}
      {showBillPeriodModal && (
        <Suspense fallback={null}>
          <GenerateBillPeriodModal
            isOpen={showBillPeriodModal}
            onClose={() => setShowBillPeriodModal(false)}
            customer={customer}
            transactions={displayedTxns || []}
            onProceed={(fromDate, toDate, daysCount) => {
              setShowBillPeriodModal(false);
              navigate(`/invoices/new?customer=${id}&from=${fromDate}&to=${toDate}&days=${daysCount}`);
            }}
            onProceedBlank={() => {
              setShowBillPeriodModal(false);
              navigate(`/invoices/new?customer=${id}`);
            }}
          />
        </Suspense>
      )}

      {/* Dynamic UPI QR Code Modal (lazy & mounted only when opened) */}
      {showUpiModal && (
        <Suspense fallback={null}>
          <UpiQrModal
            isOpen={showUpiModal}
            onClose={() => setShowUpiModal(false)}
            customerName={customer.name}
            amount={customer.balance}
            upiId={business?.upi_id || undefined}
            shopName={business?.shop_name || user?.name || 'HisabPoint Ledger'}
          />
        </Suspense>
      )}

      <ConfirmDialog
        isOpen={showArchive}
        onClose={() => setShowArchive(false)}
        onConfirm={() => archiveMutation.mutate()}
        loading={archiveMutation.isPending}
        title="Archive customer?"
        message={`Archive ${customer.name}? Financial records remain completely intact and auditable.`}
        confirmLabel="Archive"
        confirmVariant="danger"
      />

      {/* Reverse Transaction Confirmation Modal */}
      <ConfirmDialog
        isOpen={!!reversingTxn}
        onClose={() => setReversingTxn(null)}
        onConfirm={() => reversingTxn && reverseTxnMutation.mutate(reversingTxn.id)}
        loading={reverseTxnMutation.isPending}
        title="Reverse transaction?"
        message={`Create an audit-safe reversal for this ${reversingTxn?.type || ''} entry of ${reversingTxn ? formatCurrency(reversingTxn.amount) : ''}? The original entry stays in history for audit clarity.`}
        confirmLabel="Yes, Reverse"
        confirmVariant="danger"
      />
    </div>
  );
}
