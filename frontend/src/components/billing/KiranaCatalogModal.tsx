import React, { useMemo, useState } from 'react';
import { ResponsiveModal } from '../ui/ResponsiveModal';
import {
  KIRANA_CATEGORIES,
  KIRANA_ITEMS,
  searchKiranaItems,
  type KiranaCategory,
  type KiranaItem,
} from '../../data/kiranaItems';

interface KiranaCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Map of lowercased product name -> total quantity currently in the bill */
  selectedQuantities: Record<string, number>;
  onAddItem: (item: KiranaItem) => void;
  onDecrementItem: (item: KiranaItem) => void;
}

function formatQtyDisplay(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 100) / 100);
}

export function KiranaCatalogModal({
  isOpen,
  onClose,
  selectedQuantities,
  onAddItem,
  onDecrementItem,
}: KiranaCatalogModalProps) {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<KiranaCategory | 'All'>('All');

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of KIRANA_ITEMS) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  const filteredItems = useMemo(
    () => searchKiranaItems(search, activeCategory),
    [search, activeCategory]
  );

  const groupedItems = useMemo(() => {
    const map = new Map<KiranaCategory, KiranaItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.category);
      if (list) {
        list.push(item);
      } else {
        map.set(item.category, [item]);
      }
    }
    return KIRANA_CATEGORIES.filter((cat) => map.has(cat)).map((cat) => ({
      category: cat,
      items: map.get(cat)!,
    }));
  }, [filteredItems]);

  const totalSelectedCount = useMemo(
    () => Object.values(selectedQuantities).reduce((sum, q) => sum + (q > 0 ? 1 : 0), 0),
    [selectedQuantities]
  );

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Kirana Catalogues (${KIRANA_ITEMS.length} items)`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Search Bar */}
        <div className="relative">
          <svg
            className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items (e.g. toor dal, havej, goud, maggi, santoor, colgate)…"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl border-2 border-parchment-300 bg-white text-sm font-medium text-stone-900 placeholder-stone-400 focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-200"
            autoFocus
            id="input-kirana-catalog-search"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400 hover:text-stone-700 cursor-pointer"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Catalogue Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveCategory('All')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
              activeCategory === 'All'
                ? 'bg-forest-900 text-gold-300 border-forest-900 shadow-sm'
                : 'bg-white text-stone-700 border-parchment-300 hover:bg-parchment-100'
            }`}
          >
            All ({KIRANA_ITEMS.length})
          </button>
          {KIRANA_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                activeCategory === category
                  ? 'bg-forest-900 text-gold-300 border-forest-900 shadow-sm'
                  : 'bg-white text-stone-700 border-parchment-300 hover:bg-parchment-100'
              }`}
            >
              {category} ({categoryCounts[category] || 0})
            </button>
          ))}
        </div>

        {/* Grouped Catalogue List */}
        {groupedItems.length === 0 ? (
          <div className="bg-white border-2 border-parchment-200 rounded-xl p-8 text-center">
            <p className="text-sm font-bold text-stone-700">No matching kirana item found</p>
            <p className="text-xs text-stone-500 mt-1">
              Close this picker and type the custom product name directly in the bill table.
            </p>
          </div>
        ) : (
          <div className="bg-white border-2 border-parchment-300 rounded-xl max-h-[50vh] overflow-y-auto divide-y divide-parchment-200">
            {groupedItems.map((group) => (
              <section key={group.category} aria-label={group.category}>
                <div className="sticky top-0 z-10 flex items-center justify-between px-3.5 py-2 bg-parchment-100 border-b border-parchment-300">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-forest-900 font-serif">
                    {group.category}
                  </h3>
                  <span className="text-[10px] font-bold text-stone-600 font-mono">
                    {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="divide-y divide-parchment-100">
                  {group.items.map((item) => {
                    const currentQty = selectedQuantities[item.name.toLowerCase()] || 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-parchment-50 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-stone-900 truncate">{item.name}</p>
                          <p className="text-[11px] text-stone-500 truncate">per {item.unit}</p>
                        </div>

                        {currentQty > 0 ? (
                          <div className="inline-flex items-center border-2 border-forest-700 rounded-lg bg-forest-50 overflow-hidden flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => onDecrementItem(item)}
                              className="w-7 h-7 flex items-center justify-center text-sm font-black text-forest-900 hover:bg-forest-100 cursor-pointer"
                              aria-label={`Decrease ${item.name} quantity`}
                            >
                              −
                            </button>
                            <span className="min-w-[28px] px-1 text-center text-xs font-black text-forest-950 font-mono">
                              {formatQtyDisplay(currentQty)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAddItem(item)}
                              className="w-7 h-7 flex items-center justify-center text-sm font-black text-forest-900 hover:bg-forest-100 cursor-pointer"
                              aria-label={`Increase ${item.name} quantity`}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAddItem(item)}
                            className="px-3 py-1.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-gold-300 text-xs font-bold transition-all active:scale-95 cursor-pointer flex-shrink-0"
                          >
                            + Add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-parchment-300">
          <span className="text-xs font-bold text-stone-600">
            {totalSelectedCount > 0
              ? `${totalSelectedCount} kirana ${totalSelectedCount === 1 ? 'item' : 'items'} in bill`
              : 'Tap + Add to add products to your bill'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn-forest text-white text-xs font-black px-5 py-2.5 rounded-xl min-h-0"
          >
            Done
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
