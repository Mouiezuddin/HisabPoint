import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../AuthContext';

const mockGetProfile = vi.fn();
const mockLogout = vi.fn();
const mockClearLocalDatabase = vi.fn().mockResolvedValue(undefined);

vi.mock('../../../services/auth.service', () => ({
  authService: {
    getProfile: () => mockGetProfile(),
    logout: () => mockLogout(),
    login: vi.fn(),
    verify2FA: vi.fn(),
    googleAuth: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock('../../offline/indexedDb', () => ({
  clearLocalDatabase: () => mockClearLocalDatabase(),
}));

function Consumer() {
  const { user, isLoggedIn, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth-state">{isLoggedIn ? user?.email : 'logged-out'}</span>
      <button type="button" onClick={() => void logout()}>
        Logout
      </button>
    </div>
  );
}

describe('AuthContext session safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('preserves cached session when profile refresh fails due to network error', async () => {
    localStorage.setItem('ledger_access_token', 'tok-123');
    localStorage.setItem(
      'ledger_user_cache',
      JSON.stringify({ id: 'u1', email: 'shop@test.com', name: 'Shop' })
    );
    mockGetProfile.mockRejectedValueOnce(new Error('Network Error'));

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <Consumer />
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(mockGetProfile).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('shop@test.com');
    expect(localStorage.getItem('ledger_access_token')).toBe('tok-123');
  });

  it('clears cached session, query cache, and IndexedDB on 401 refresh failure', async () => {
    localStorage.setItem('ledger_access_token', 'tok-expired');
    localStorage.setItem(
      'ledger_user_cache',
      JSON.stringify({ id: 'u1', email: 'shop@test.com', name: 'Shop' })
    );
    localStorage.setItem('hisab_customers_cache', 'stale');
    mockGetProfile.mockRejectedValueOnce({ response: { status: 401 } });

    const qc = new QueryClient();
    qc.setQueryData(['customers'], [{ id: 'c1' }]);
    const clearSpy = vi.spyOn(qc, 'clear');

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <Consumer />
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('logged-out');
    });
    expect(localStorage.getItem('ledger_access_token')).toBeNull();
    expect(localStorage.getItem('hisab_customers_cache')).toBeNull();
    expect(clearSpy).toHaveBeenCalled();
    expect(mockClearLocalDatabase).toHaveBeenCalled();
  });

  it('clears local data, query cache, and IndexedDB on logout', async () => {
    localStorage.setItem('ledger_access_token', 'tok-123');
    localStorage.setItem('ledger_refresh_token', 'ref-123');
    localStorage.setItem(
      'ledger_user_cache',
      JSON.stringify({ id: 'u1', email: 'shop@test.com', name: 'Shop' })
    );
    localStorage.setItem('hisab_customers_cache', 'cust-data');
    localStorage.setItem('hisab_dashboard_cache', 'dash-data');
    mockGetProfile.mockResolvedValueOnce({ id: 'u1', email: 'shop@test.com', name: 'Shop' });
    mockLogout.mockResolvedValueOnce({ message: 'ok' });

    const qc = new QueryClient();
    const clearSpy = vi.spyOn(qc, 'clear');

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <Consumer />
        </AuthProvider>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('logged-out');
    });
    expect(localStorage.getItem('ledger_access_token')).toBeNull();
    expect(localStorage.getItem('ledger_refresh_token')).toBeNull();
    expect(localStorage.getItem('hisab_customers_cache')).toBeNull();
    expect(localStorage.getItem('hisab_dashboard_cache')).toBeNull();
    expect(clearSpy).toHaveBeenCalled();
    expect(mockClearLocalDatabase).toHaveBeenCalled();
  });
});
