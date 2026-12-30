import api from './api';
import type { PaginatedResponse } from '../types';
import type {
  Invoice,
  InvoiceListItem,
  InvoiceCreatePayload,
} from '../types/invoice';

export const invoiceService = {
  async getInvoices(params?: {
    status?: string;
    search?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<InvoiceListItem[]> {
    const res = await api.get('/invoices/', { params });
    if (res.data.results) return res.data.results;
    return res.data;
  },

  async getInvoicesPage(params?: {
    status?: string;
    search?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<InvoiceListItem>> {
    const res = await api.get('/invoices/', { params });
    if (Array.isArray(res.data)) {
      return { count: res.data.length, next: null, previous: null, results: res.data };
    }
    return res.data;
  },

  async getInvoiceById(id: string): Promise<Invoice> {
    const res = await api.get(`/invoices/${id}/`);
    return res.data;
  },

  async createInvoice(
    data: InvoiceCreatePayload
  ): Promise<{ invoice: Invoice; message: string }> {
    const res = await api.post('/invoices/', data);
    return res.data;
  },

  async cancelInvoice(
    id: string
  ): Promise<{ invoice: Invoice; message: string }> {
    const res = await api.post(`/invoices/${id}/cancel/`);
    return res.data;
  },

  async getNextInvoiceNumber(): Promise<string> {
    const res = await api.get('/invoices/next-number/');
    return res.data.next_number;
  },

  async getInvoicePdfBlob(id: string): Promise<Blob> {
    const res = await api.get(`/invoices/${id}/pdf/`, {
      responseType: 'blob',
    });
    return new Blob([res.data], { type: 'application/pdf' });
  },

  triggerPdfDownload(blob: Blob, invoiceNumber?: string, id?: string): string {
    const filename = `Invoice_${invoiceNumber || id || 'bill'}.pdf`;
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    return filename;
  },

  async downloadInvoicePdf(id: string, invoiceNumber?: string): Promise<void> {
    const blob = await this.getInvoicePdfBlob(id);
    this.triggerPdfDownload(blob, invoiceNumber, id);
  },
};
