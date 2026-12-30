import api from './api';
import type { Transaction, DashboardData, CreateTransactionData, PaginatedResponse } from '../types';

export const ledgerService = {
  async getTransactions(customerId: string): Promise<Transaction[]> {
    const res = await api.get(`/customers/${customerId}/transactions/`);
    if (res.data.results) return res.data.results;
    return res.data;
  },

  async createTransaction(
    customerId: string,
    data: CreateTransactionData
  ): Promise<{ transaction: Transaction; balance: string; message: string }> {
    const res = await api.post(`/customers/${customerId}/transactions/`, data);
    return res.data;
  },

  async getTransaction(id: string): Promise<Transaction> {
    const res = await api.get(`/transactions/${id}/`);
    return res.data;
  },

  async updateTransaction(
    id: string,
    data: { description?: string; transaction_date?: string }
  ): Promise<Transaction> {
    const res = await api.patch(`/transactions/${id}/`, data);
    return res.data;
  },

  async reverseTransaction(
    id: string
  ): Promise<{ reversal: Transaction; balance: string; message: string }> {
    const res = await api.post(`/transactions/${id}/reverse/`);
    return res.data;
  },

  async deleteTransaction(
    id: string
  ): Promise<{ message: string; balance?: string }> {
    const res = await api.delete(`/transactions/${id}/`);
    return res.data;
  },

  async getDashboard(): Promise<DashboardData> {
    const res = await api.get('/dashboard/');
    return res.data;
  },

  async getAllTransactions(limit?: number | unknown): Promise<Transaction[]> {
    const limitNum = typeof limit === 'number' ? limit : undefined;
    const res = await api.get('/transactions/', {
      params: limitNum ? { limit: limitNum } : undefined,
    });
    if (res.data.results) return res.data.results;
    return res.data;
  },

  async getAllTransactionsPage(params?: {
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<Transaction>> {
    const res = await api.get('/transactions/', { params });
    if (Array.isArray(res.data)) {
      return { count: res.data.length, next: null, previous: null, results: res.data };
    }
    return res.data;
  },
};

