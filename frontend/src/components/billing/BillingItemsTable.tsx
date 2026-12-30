import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import type { InvoiceItemInput } from '../../types/invoice';
import { KIRANA_ITEMS, searchKiranaItems, type KiranaItem } from '../../data/kiranaItems';
import { KiranaCatalogModal } from './KiranaCatalogModal';

export const QUANTITY_UNITS = [
  'kg',
  'g',
  'ltr',
  'ml',
  'pcs',
  'packet',
  'bottle',
  'box',
  'dozen',
  'bag',
  'jar',
  'tube',
  'pair',
  'meter',
] as const;

export interface BillingItemRow extends InvoiceItemInput {
  _key: string;
  /** Local high-precision per-unit rate so non-divisible bundle amounts scale cleanly on +/- */
  _unitRate?: number | null;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function createEmptyBillingRow(): BillingItemRow {
  return {
    _key: crypto.randomUUID(),
    name: '',
    quantity: 1,
    unit: 'pcs',
    unit_price: null,
    amount: 0,
    _unitRate: null,
  };
}

function stepQuantityValue(current: number | null | undefined, direction: 1 | -1): number {
  const safe = typeof current === 'number' && !isNaN(current) && current > 0 ? current : 0;
  if (direction === 1) {
    if (safe === 0) return 1;
    const step = Number.isInteger(safe) ? 1 : 0.5;
    return roundCurrency(safe + step);
  }
  if (safe <= 1) {
    if (safe > 0.5) return 0.5;
    if (safe > 0.25) return 0.25;
    return safe > 0 ? safe : 1;
  }
  const step = Number.isInteger(safe) ? 1 : 0.5;
  return Math.max(0.25, roundCurrency(safe - step));
}

function computeLineAmount(item: BillingItemRow): number {
  const q = typeof item.quantity === 'number' ? item.quantity : parseFloat(String(item.quantity ?? ''));
  const p = typeof item.unit_price === 'number' ? item.unit_price : parseFloat(String(item.unit_price ?? ''));
  if (!isNaN(q) && !isNaN(p) && q > 0 && p > 0) {
    return roundCurrency(q * p);
  }
  const a = typeof item.amount === 'number' ? item.amount : parseFloat(String(item.amount ?? ''));
  if (!isNaN(a) && a > 0) {
    return roundCurrency(a);
  }
  return 0;
}

interface AmountInputProps {
  value: number;
  onChangeAmount: (val: number) => void;
  ariaLabel: string;
}

function AmountInput({ value, onChangeAmount, ariaLabel }: AmountInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = isFocused ? draft : value > 0 ? value.toFixed(2) : '';

  return (
    <div className="relative flex items-center">
      <span className="absolute left-2.5 text-sm font-black text-forest-800 pointer-events-none select-none">
        ₹
      </span>
      <input
        type="number"
        min="0"
        step="0.01"
        placeholder="0.00"
        aria-label={ariaLabel}
        value={displayValue}
        onFocus={() => {
          setIsFocused(true);
          setDraft(value > 0 ? String(value) : '');
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw === '') {
            onChangeAmount(0);
            return;
          }
          const parsed = parseFloat(raw);
          if (!isNaN(parsed) && parsed >= 0) {
            onChangeAmount(parsed);
          }
        }}
        onBlur={() => {
          setIsFocused(false);
        }}
        className="w-full pl-6 pr-2 py-2 rounded-xl border-2 border-parchment-300 bg-white text-sm font-black text-right text-forest-900 font-tabular tabular-nums focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-200 transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
    </div>
  );
}

interface ProductNameAutocompleteProps {
  value: string;
  onChangeText: (text: string) => void;
  onSelectKirana: (item: KiranaItem) => void;
  ariaLabel: string;
}

function ProductNameAutocomplete({
  value,
  onChangeText,
  onSelectKirana,
  ariaLabel,
}: ProductNameAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(() => {
    const matches = searchKiranaItems(value);
    return matches.slice(0, 25);
  }, [value]);

  useEffect(() => {
    setActiveIndex(0);
  }, [value, open]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleSelect = (item: KiranaItem) => {
    onSelectKirana(item);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <input
        type="text"
        placeholder="Search or enter product…"
        aria-label={ariaLabel}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open || suggestions.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => (prev + 1) % suggestions.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            handleSelect(suggestions[activeIndex] || suggestions[0]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="w-full px-3 py-2 rounded-xl border-2 border-parchment-300 bg-white text-sm font-bold text-stone-900 placeholder-stone-400 focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-200 transition-colors"
      />

      {open && suggestions.length > 0 && (
        <div
          className="absolute left-0 right-0 sm:min-w-[280px] z-30 mt-1 bg-white rounded-xl border-2 border-parchment-300 shadow-xl max-h-60 overflow-y-auto divide-y divide-parchment-100"
          role="listbox"
          aria-label="Kirana product suggestions"
        >
          {suggestions.map((suggestion, idx) => (
            <button
              key={suggestion.id}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              onMouseDown={(e) => {
                // Prevent blur before click selection fires
                e.preventDefault();
                handleSelect(suggestion);
              }}
              onMouseEnter={() => setActiveIndex(idx)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                idx === activeIndex ? 'bg-forest-50 text-forest-950' : 'hover:bg-parchment-50 text-stone-900'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{suggestion.name}</p>
                <p className="text-[10px] text-stone-500 truncate">
                  {suggestion.category} · per {suggestion.unit}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface BillingItemsTableProps {
  items: BillingItemRow[];
  onChangeItems: React.Dispatch<React.SetStateAction<BillingItemRow[]>>;
}

export function BillingItemsTable({ items, onChangeItems }: BillingItemsTableProps) {
  const [showCatalog, setShowCatalog] = useState(false);

  const selectedQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of items) {
      const key = (row.name || '').trim().toLowerCase();
      if (!key) continue;
      const qty = typeof row.quantity === 'number' && row.quantity > 0 ? row.quantity : 1;
      map[key] = roundCurrency((map[key] || 0) + qty);
    }
    return map;
  }, [items]);

  const handleProductTextChange = useCallback(
    (key: string, text: string) => {
      onChangeItems((prev) =>
        prev.map((item) => (item._key === key ? { ...item, name: text } : item))
      );
    },
    [onChangeItems]
  );

  const handleSelectKiranaForRow = useCallback(
    (key: string, product: KiranaItem) => {
      onChangeItems((prev) =>
        prev.map((item) => {
          if (item._key !== key) return item;
          const qty = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1;
          return {
            ...item,
            name: product.name,
            unit: product.unit,
            quantity: qty,
            unit_price: null,
            _unitRate: null,
            amount: 0,
          };
        })
      );
    },
    [onChangeItems]
  );

  const handleQuantityChange = useCallback(
    (key: string, nextQty: number | null) => {
      onChangeItems((prev) =>
        prev.map((item) => {
          if (item._key !== key) return item;

          if (nextQty === null) {
            return { ...item, quantity: null };
          }

          if (isNaN(nextQty) || nextQty <= 0) {
            return { ...item, quantity: nextQty };
          }

          const cleanQty = roundCurrency(nextQty);
          const effectiveRate =
            typeof item._unitRate === 'number' && item._unitRate > 0
              ? item._unitRate
              : typeof item.unit_price === 'number' && item.unit_price > 0
              ? item.unit_price
              : typeof item.amount === 'number' && item.amount > 0
              ? item.amount / (typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1)
              : null;

          if (effectiveRate !== null && effectiveRate > 0) {
            const newAmount = roundCurrency(cleanQty * effectiveRate);
            const roundedRate = roundCurrency(effectiveRate);
            const exact = Math.abs(roundedRate * cleanQty - newAmount) < 0.001;
            return {
              ...item,
              quantity: cleanQty,
              unit: item.unit || 'pcs',
              _unitRate: effectiveRate,
              unit_price: exact ? roundedRate : null,
              amount: newAmount,
            };
          }

          return {
            ...item,
            quantity: cleanQty,
            unit: item.unit || 'pcs',
          };
        })
      );
    },
    [onChangeItems]
  );

  const handleUnitChange = useCallback(
    (key: string, nextUnit: string) => {
      onChangeItems((prev) =>
        prev.map((item) => (item._key === key ? { ...item, unit: nextUnit } : item))
      );
    },
    [onChangeItems]
  );

  const handleAmountChange = useCallback(
    (key: string, nextAmount: number) => {
      onChangeItems((prev) =>
        prev.map((item) => {
          if (item._key !== key) return item;
          const cleanAmount = roundCurrency(Math.max(0, nextAmount));
          const qty = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : null;

          if (cleanAmount <= 0) {
            return {
              ...item,
              amount: 0,
              unit_price: null,
              _unitRate: null,
            };
          }

          if (qty !== null) {
            const rawRate = cleanAmount / qty;
            const roundedRate = roundCurrency(rawRate);
            const exact = Math.abs(roundedRate * qty - cleanAmount) < 0.001;
            return {
              ...item,
              amount: cleanAmount,
              unit_price: exact ? roundedRate : null,
              _unitRate: rawRate,
            };
          }

          return {
            ...item,
            amount: cleanAmount,
            unit_price: null,
            _unitRate: null,
          };
        })
      );
    },
    [onChangeItems]
  );

  const handleRemoveRow = useCallback(
    (key: string) => {
      onChangeItems((prev) => {
        if (prev.length <= 1) {
          return [createEmptyBillingRow()];
        }
        return prev.filter((item) => item._key !== key);
      });
    },
    [onChangeItems]
  );

  const handleAddRow = useCallback(() => {
    onChangeItems((prev) => [...prev, createEmptyBillingRow()]);
  }, [onChangeItems]);

  const handleCatalogAdd = useCallback(
    (product: KiranaItem) => {
      onChangeItems((prev) => {
        const lowerName = product.name.toLowerCase();
        const existingIdx = prev.findIndex((row) => (row.name || '').trim().toLowerCase() === lowerName);

        if (existingIdx >= 0) {
          return prev.map((row, idx) => {
            if (idx !== existingIdx) return row;
            const prevQty = typeof row.quantity === 'number' && row.quantity > 0 ? row.quantity : 1;
            const nextQty = stepQuantityValue(row.quantity, 1);
            const rate =
              typeof row._unitRate === 'number' && row._unitRate > 0
                ? row._unitRate
                : typeof row.unit_price === 'number' && row.unit_price > 0
                ? row.unit_price
                : typeof row.amount === 'number' && row.amount > 0
                ? row.amount / prevQty
                : null;
            if (rate !== null && rate > 0) {
              const newAmount = roundCurrency(nextQty * rate);
              const roundedRate = roundCurrency(rate);
              const exact = Math.abs(roundedRate * nextQty - newAmount) < 0.001;
              return {
                ...row,
                quantity: nextQty,
                unit: row.unit || product.unit,
                _unitRate: rate,
                unit_price: exact ? roundedRate : null,
                amount: newAmount,
              };
            }
            return {
              ...row,
              quantity: nextQty,
              unit: row.unit || product.unit,
            };
          });
        }

        const newEntry: BillingItemRow = {
          _key: crypto.randomUUID(),
          name: product.name,
          quantity: 1,
          unit: product.unit,
          unit_price: null,
          _unitRate: null,
          amount: 0,
        };

        // Reuse the first blank row instead of leaving an empty starter line
        const blankIdx = prev.findIndex((row) => !(row.name || '').trim() && !(row.amount && row.amount > 0));
        if (blankIdx >= 0) {
          return prev.map((row, idx) => (idx === blankIdx ? { ...newEntry, _key: row._key } : row));
        }

        return [...prev, newEntry];
      });
    },
    [onChangeItems]
  );

  const handleCatalogDecrement = useCallback(
    (product: KiranaItem) => {
      onChangeItems((prev) => {
        const lowerName = product.name.toLowerCase();
        const existingIdx = prev.findIndex((row) => (row.name || '').trim().toLowerCase() === lowerName);
        if (existingIdx < 0) return prev;

        const target = prev[existingIdx];
        const currentQty = typeof target.quantity === 'number' && target.quantity > 0 ? target.quantity : 1;

        if (currentQty <= 1) {
          if (prev.length <= 1) return [createEmptyBillingRow()];
          return prev.filter((_, idx) => idx !== existingIdx);
        }

        const nextQty = stepQuantityValue(currentQty, -1);
        const rate =
          typeof target._unitRate === 'number' && target._unitRate > 0
            ? target._unitRate
            : typeof target.unit_price === 'number' && target.unit_price > 0
            ? target.unit_price
            : typeof target.amount === 'number' && target.amount > 0
            ? target.amount / currentQty
            : null;

        if (rate !== null && rate > 0) {
          const newAmount = roundCurrency(nextQty * rate);
          const roundedRate = roundCurrency(rate);
          const exact = Math.abs(roundedRate * nextQty - newAmount) < 0.001;

          return prev.map((row, idx) =>
            idx === existingIdx
              ? {
                  ...row,
                  quantity: nextQty,
                  _unitRate: rate,
                  unit_price: exact ? roundedRate : null,
                  amount: newAmount,
                }
              : row
          );
        }

        return prev.map((row, idx) =>
          idx === existingIdx ? { ...row, quantity: nextQty } : row
        );
      });
    },
    [onChangeItems]
  );

  return (
    <div className="bg-parchment-50 rounded-2xl p-4 sm:p-5 border-2 border-parchment-300 shadow-md space-y-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-stone-700 uppercase tracking-wider font-serif">
            Billing Products
          </h2>
          <p className="text-[11px] text-stone-500">
            Search any kirana item or type a custom product name
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCatalog(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-forest-50 hover:bg-forest-100 text-forest-900 border border-forest-300 text-xs font-bold transition-colors cursor-pointer"
          id="btn-open-kirana-catalog"
        >
          <svg
            className="w-3.5 h-3.5 text-forest-800"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
            <path d="M3 8l9 5 9-5M12 13v8" />
          </svg>
          <span>Kirana Items ({KIRANA_ITEMS.length})</span>
        </button>
      </div>

      {/* Product | Quantity | Amount Table */}
      <div className="bg-white rounded-xl border-2 border-parchment-300">
        {/* Column Header Row (Product | Quantity | Amount) */}
        <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.4fr)_198px_minmax(108px,0.7fr)_40px] gap-3 items-center px-4 py-3 bg-parchment-100 border-b-2 border-parchment-300 rounded-t-[10px]">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-stone-700 font-serif">
            <svg
              className="w-4 h-4 text-forest-800 flex-shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
              <path d="M3 8l9 5 9-5M12 13v8" />
            </svg>
            <span>Product</span>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wider text-stone-700 font-serif">
            <svg
              className="w-4 h-4 text-forest-800 flex-shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="M12 3v18M5 8h14" />
              <path d="M5 8l-2.5 6a2.5 2.5 0 005 0L5 8zM19 8l-2.5 6a2.5 2.5 0 005 0L19 8z" />
              <path d="M8 21h8" />
            </svg>
            <span>Quantity</span>
          </div>

          <div className="flex items-center justify-end gap-1.5 text-xs font-black uppercase tracking-wider text-stone-700 font-serif pr-1">
            <span className="text-forest-800 font-sans text-sm font-black">₹</span>
            <span>Amount</span>
          </div>

          <div aria-hidden="true" />
        </div>

        {/* Rows */}
        <div className="divide-y divide-parchment-200">
          {items.map((item, idx) => {
            const lineAmount = computeLineAmount(item);
            const isOnlyEmptyRow =
              items.length === 1 && !(item.name || '').trim() && lineAmount === 0;
            const qtyNumeric =
              typeof item.quantity === 'number' && !isNaN(item.quantity) ? item.quantity : null;
            const currentUnit = item.unit || 'pcs';
            const unitOptions = QUANTITY_UNITS.includes(currentUnit as (typeof QUANTITY_UNITS)[number])
              ? QUANTITY_UNITS
              : ([currentUnit, ...QUANTITY_UNITS] as readonly string[]);

            return (
              <div
                key={item._key}
                className="p-3 sm:px-4 sm:py-3 flex flex-col gap-2.5 sm:grid sm:grid-cols-[minmax(0,1.4fr)_198px_minmax(108px,0.7fr)_40px] sm:gap-3 sm:items-center"
              >
                {/* Product */}
                <div className="min-w-0">
                  <label className="sm:hidden flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                    <span>Product #{idx + 1}</span>
                  </label>
                  <ProductNameAutocomplete
                    value={item.name}
                    ariaLabel={`Product ${idx + 1} name`}
                    onChangeText={(text) => handleProductTextChange(item._key, text)}
                    onSelectKirana={(product) => handleSelectKiranaForRow(item._key, product)}
                  />
                </div>

                {/* Quantity Stepper + Unit Measure (kg, g, ltr, ml, pcs, etc.) */}
                <div className="min-w-0">
                  <span className="sm:hidden block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                    Quantity & Measure
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center border-2 border-parchment-300 rounded-xl bg-parchment-50 overflow-hidden h-[40px] flex-1 sm:flex-none sm:w-[116px]">
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(item._key, stepQuantityValue(qtyNumeric, -1))}
                        disabled={qtyNumeric !== null && qtyNumeric <= 0.25}
                        className="w-8 h-full flex items-center justify-center text-base font-black text-stone-700 hover:bg-parchment-200 active:bg-parchment-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer select-none flex-shrink-0"
                        aria-label={`Decrease quantity for item ${idx + 1}`}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder="-"
                        aria-label={`Quantity for item ${idx + 1}`}
                        value={qtyNumeric !== null ? qtyNumeric : ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            handleQuantityChange(item._key, null);
                          } else {
                            handleQuantityChange(item._key, parseFloat(raw));
                          }
                        }}
                        className="w-full min-w-0 h-full bg-white text-center text-sm font-black text-stone-900 font-mono focus:outline-none focus:bg-parchment-50 px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(item._key, stepQuantityValue(qtyNumeric, 1))}
                        className="w-8 h-full flex items-center justify-center text-base font-black text-stone-700 hover:bg-parchment-200 active:bg-parchment-300 transition-colors cursor-pointer select-none flex-shrink-0"
                        aria-label={`Increase quantity for item ${idx + 1}`}
                      >
                        +
                      </button>
                    </div>

                    <select
                      value={currentUnit}
                      aria-label={`Unit for item ${idx + 1}`}
                      onChange={(e) => handleUnitChange(item._key, e.target.value)}
                      className="w-[82px] sm:w-[76px] h-[40px] px-1.5 rounded-xl border-2 border-parchment-300 bg-white text-xs font-bold text-stone-800 focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-200 transition-colors cursor-pointer flex-shrink-0"
                    >
                      {unitOptions.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Mobile bottom row for Amount + Delete; desktop display: contents */}
                <div className="flex items-end gap-2 sm:contents">
                  {/* Amount */}
                  <div className="flex-1 min-w-0">
                    <span className="sm:hidden block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                      Amount
                    </span>
                    <AmountInput
                      value={lineAmount}
                      ariaLabel={`Amount for item ${idx + 1}`}
                      onChangeAmount={(val) => handleAmountChange(item._key, val)}
                    />
                  </div>

                  {/* Delete Row */}
                  <div className="flex justify-end flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(item._key)}
                      disabled={isOnlyEmptyRow}
                      className="w-10 h-[40px] flex items-center justify-center rounded-xl border border-parchment-300 bg-parchment-100 text-stone-500 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer flex-shrink-0"
                      aria-label={`Remove item ${idx + 1}`}
                      title={items.length <= 1 ? 'Clear row' : 'Remove product'}
                    >
                      <svg
                        className="w-4 h-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        aria-hidden="true"
                      >
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
                        <path d="M10 11v6M14 11v6" />
                        <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Product Button */}
      <button
        type="button"
        onClick={handleAddRow}
        className="w-full py-3 rounded-xl border-2 border-dashed border-parchment-400 bg-parchment-50 hover:bg-parchment-100 hover:border-forest-700 text-sm font-black text-forest-900 flex items-center justify-center gap-2 transition-all cursor-pointer"
        id="btn-add-item"
      >
        <span className="text-base leading-none">+</span>
        <span>Add Product</span>
      </button>

      {/* Kirana Catalog Picker Modal */}
      <KiranaCatalogModal
        isOpen={showCatalog}
        onClose={() => setShowCatalog(false)}
        selectedQuantities={selectedQuantities}
        onAddItem={handleCatalogAdd}
        onDecrementItem={handleCatalogDecrement}
      />
    </div>
  );
}
