import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import {
  BillingItemsTable,
  createEmptyBillingRow,
  type BillingItemRow,
} from '../BillingItemsTable';
import { KIRANA_CATEGORIES, KIRANA_ITEMS } from '../../../data/kiranaItems';

function Harness({
  initialItems,
  onInspect,
}: {
  initialItems?: BillingItemRow[];
  onInspect?: (items: BillingItemRow[]) => void;
}) {
  const [items, setItems] = useState<BillingItemRow[]>(
    initialItems ?? [createEmptyBillingRow()]
  );

  const handleChange: React.Dispatch<React.SetStateAction<BillingItemRow[]>> = (action) => {
    setItems((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      onInspect?.(next);
      return next;
    });
  };

  return <BillingItemsTable items={items} onChangeItems={handleChange} />;
}

describe('Kirana catalog integrity', () => {
  it('contains all 108 user-provided items with unique IDs, names, and distinct catalogues', () => {
    const ids = KIRANA_ITEMS.map((i) => i.id);
    const names = KIRANA_ITEMS.map((i) => i.name.toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    expect(KIRANA_ITEMS.length).toBe(108);
    expect(KIRANA_CATEGORIES.length).toBe(13);
    for (const cat of KIRANA_CATEGORIES) {
      expect(KIRANA_ITEMS.some((item) => item.category === cat)).toBe(true);
    }
    for (const item of KIRANA_ITEMS) {
      expect('defaultPrice' in item).toBe(false);
      expect(item.unit.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('BillingItemsTable', () => {
  it('renders Product, Quantity, Amount headers and Add Product button', () => {
    render(<Harness />);
    expect(screen.getByText('Product')).toBeInTheDocument();
    expect(screen.getAllByText('Quantity').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Amount').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /add product/i })).toBeInTheDocument();
  });

  it('selects a kirana product from autocomplete and updates amount on quantity increment', () => {
    let latest: BillingItemRow[] = [];
    render(<Harness onInspect={(next) => { latest = next; }} />);

    const productInput = screen.getByLabelText('Product 1 name');
    fireEvent.focus(productInput);
    fireEvent.change(productInput, { target: { value: 'basmati' } });

    const option = screen.getByRole('option', { name: /Basmati Rice/i });
    fireEvent.mouseDown(option);

    expect(productInput).toHaveValue('Basmati Rice');
    const amountInput = screen.getByLabelText('Amount for item 1');
    expect(amountInput).toHaveValue(null);

    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: '110' } });
    fireEvent.blur(amountInput);
    expect(amountInput).toHaveValue(110);

    fireEvent.click(screen.getByLabelText('Increase quantity for item 1'));
    expect(screen.getByLabelText('Quantity for item 1')).toHaveValue(2);
    expect(screen.getByLabelText('Amount for item 1')).toHaveValue(220);
    expect(latest[0].unit_price).toBe(110);
    expect(latest[0].amount).toBe(220);
  });

  it('supports regional and spelling aliases in grouped catalogues', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: /kirana items/i }));
    const dialog = screen.getByRole('dialog');

    // Grouped catalogue headers are visible when viewing All
    expect(within(dialog).getByRole('region', { name: 'Dal & Pulses' })).toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'Bath Soaps' })).toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'Oral Care (Toothpaste)' })).toBeInTheDocument();

    const searchInput = within(dialog).getByPlaceholderText(/search items/i);
    fireEvent.change(searchInput, { target: { value: 'lifebouy' } });

    expect(within(dialog).getByText('Lifebuoy Soap')).toBeInTheDocument();
    expect(within(dialog).queryByText(/₹/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /\+ add/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /done/i }));

    expect(screen.getByLabelText('Product 1 name')).toHaveValue('Lifebuoy Soap');
    expect(screen.getByLabelText('Amount for item 1')).toHaveValue(null);
  });

  it('finds all key items from user list (goud, havej, badam, charoli, magi, avlaki, patroli, muknya, vp)', () => {
    const terms = ['goud', 'havej', 'havej powder', 'badam', 'charoli', 'magi', 'yipee', 'avlaki', 'patroli', 'muknya', 'vp', 'fighter', 'more light', 'chicken massala'];
    for (const term of terms) {
      const found = KIRANA_ITEMS.some(
        (item) =>
          item.name.toLowerCase().includes(term) ||
          item.aliases?.some((a) => a.toLowerCase() === term)
      );
      expect(found, `Expected item matching "${term}"`).toBe(true);
    }
  });

  it('adds and removes product rows cleanly', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: /add product/i }));
    expect(screen.getByLabelText('Product 2 name')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Remove item 2'));
    expect(screen.queryByLabelText('Product 2 name')).not.toBeInTheDocument();
  });

  it('keeps unit_price null and preserves quantity for non-divisible bundle amounts', () => {
    let latest: BillingItemRow[] = [];
    render(<Harness onInspect={(next) => { latest = next; }} />);

    fireEvent.change(screen.getByLabelText('Quantity for item 1'), { target: { value: '3' } });
    const amountInput = screen.getByLabelText('Amount for item 1');
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: '100' } });
    fireEvent.blur(amountInput);

    expect(latest[0].quantity).toBe(3);
    expect(latest[0].amount).toBe(100);
    expect(latest[0].unit_price).toBeNull();
  });

  it('shows and updates quantity measures such as kg, g, and ltr', () => {
    let latest: BillingItemRow[] = [];
    render(<Harness onInspect={(next) => { latest = next; }} />);

    const unitSelect = screen.getByLabelText('Unit for item 1');
    expect(within(unitSelect).getByRole('option', { name: 'kg' })).toBeInTheDocument();
    expect(within(unitSelect).getByRole('option', { name: 'g' })).toBeInTheDocument();
    expect(within(unitSelect).getByRole('option', { name: 'ltr' })).toBeInTheDocument();

    fireEvent.change(unitSelect, { target: { value: 'ltr' } });
    expect(unitSelect).toHaveValue('ltr');
    expect(latest[0].unit).toBe('ltr');
  });
});
