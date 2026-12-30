import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { InvoiceDetailPage } from '../InvoiceDetailPage';
import { invoiceService } from '../../../services/invoice.service';
import type { Invoice } from '../../../types/invoice';

vi.mock('../../../services/invoice.service', () => ({
  invoiceService: {
    getInvoiceById: vi.fn(),
    cancelInvoice: vi.fn(),
    getInvoicePdfBlob: vi.fn(),
    triggerPdfDownload: vi.fn(),
    downloadInvoicePdf: vi.fn(),
  },
}));

vi.mock('../../../services/auth.service', () => ({
  authService: {
    getBusinessProfile: vi.fn().mockResolvedValue({
      shop_name: 'Demo Kirana',
      owner_name: 'Demo Owner',
      phone: '9876543210',
      address: 'Main Market',
      gstin: '',
    }),
  },
}));

vi.mock('../../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Demo Owner' } }),
}));

vi.mock('../../../components/ui/Toast', () => ({
  showToast: vi.fn(),
}));

const sampleInvoice: Invoice = {
  id: 'inv-123',
  customer_id: null,
  customer_name: 'Ramesh',
  customer_phone: '9876543210',
  invoice_number: 'RP-000001',
  invoice_date: '2026-12-30',
  due_date: null,
  payment_status: 'paid',
  payment_mode: 'cash',
  subtotal: '220.00',
  discount_type: 'flat',
  discount_value: '0.00',
  discount_amount: '0.00',
  tax_rate: '0.00',
  tax_amount: '0.00',
  total_amount: '220.00',
  paid_amount: '220.00',
  balance_due: '0.00',
  notes: '',
  terms: 'Goods once sold will not be taken back.',
  ledger_transaction_id: null,
  items: [
    {
      id: 'item-1',
      name: 'Basmati Rice',
      quantity: '2.00',
      unit: 'kg',
      unit_price: '110.00',
      amount: '220.00',
      order: 0,
    },
  ],
  created_at: '2026-12-30T00:00:00Z',
  updated_at: '2026-12-30T00:00:00Z',
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/invoices/inv-123']}>
        <Routes>
          <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('InvoiceDetailPage WhatsApp PDF transfer', () => {
  const originalShare = navigator.share;
  const originalCanShare = navigator.canShare;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(invoiceService.getInvoiceById).mockResolvedValue(sampleInvoice);
    vi.mocked(invoiceService.getInvoicePdfBlob).mockResolvedValue(
      new Blob(['%PDF-1.4 fake'], { type: 'application/pdf' })
    );
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: originalCanShare, configurable: true });
  });

  it('shares the PDF file directly via Web Share API when supported', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: canShareMock, configurable: true });

    renderPage();
    const button = await screen.findByRole('button', { name: /send pdf on whatsapp/i });
    fireEvent.click(button);

    await waitFor(() => {
      expect(invoiceService.getInvoicePdfBlob).toHaveBeenCalledWith('inv-123');
      expect(shareMock).toHaveBeenCalledTimes(1);
    });

    const callArg = shareMock.mock.calls[0][0];
    expect(callArg.files).toHaveLength(1);
    expect(callArg.files[0]).toBeInstanceOf(File);
    expect(callArg.files[0].name).toBe('Invoice_RP-000001.pdf');
    expect(callArg.files[0].type).toBe('application/pdf');
    expect(invoiceService.triggerPdfDownload).not.toHaveBeenCalled();
  });

  it('downloads PDF and opens WhatsApp chat when file sharing is unavailable', async () => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);

    renderPage();
    const button = await screen.findByRole('button', { name: /send pdf on whatsapp/i });
    fireEvent.click(button);

    await waitFor(() => {
      expect(invoiceService.triggerPdfDownload).toHaveBeenCalledTimes(1);
      expect(openSpy).toHaveBeenCalledTimes(1);
    });

    expect(openSpy.mock.calls[0][0]).toContain('https://wa.me/919876543210?text=');
    openSpy.mockRestore();
  });
});
