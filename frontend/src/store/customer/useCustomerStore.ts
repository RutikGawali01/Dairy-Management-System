import { create } from 'zustand';
import { request } from '../../utils/api';
import type { StoreStatus } from '../utils/asyncHelper';
import { queryClient } from '../../lib/queryClient';
import { QUERY_KEYS } from '../../queries/keys';

export interface Customer {
  id: string;
  code: number;
  name: string;
  mobile: string;
  address?: string;
  milkType: 'COW' | 'BUFFALO';
  bankName?: string;
  accountNo?: string;
  ifscCode?: string;
  advanceBalance: number;
  isActive: boolean;
  createdAt: string;
  adminId: string;
}

export interface AddFarmerInput {
  customerCode: string;
  fullName: string;
  mobile: string;
  address?: string;
  milkType: 'COW' | 'BUFFALO';
}

export interface UpdateFarmerInput {
  fullName?: string;
  mobile?: string;
  address?: string;
  milkType?: 'COW' | 'BUFFALO';
  bankName?: string;
  accountNo?: string;
  ifscCode?: string;
}

export interface AddFarmerResult {
  success: boolean;
  error?: string;
  farmer?: Customer;
}

export interface CustomerState {
  // Data
  farmers: Customer[];

  // Status
  status: StoreStatus;
  error: string | null;

  // Actions
  fetchFarmers: () => Promise<void>;
  createFarmer: (farmer: AddFarmerInput) => Promise<AddFarmerResult>;
  addFarmer: (farmer: AddFarmerInput) => Promise<AddFarmerResult>; // Alias for backward compatibility
  updateFarmer: (id: string, farmer: UpdateFarmerInput) => Promise<AddFarmerResult>;
  toggleFarmerStatus: (id: string) => Promise<boolean>;
  reset: () => void;
}

const initialCustomerData = {
  farmers: [],
  status: 'idle' as StoreStatus,
  error: null,
};

export const useCustomerStore = create<CustomerState>((set, get) => ({
  ...initialCustomerData,

  // ── FETCH ALL CUSTOMERS ────────────────────────────────────────────────────
  fetchFarmers: async () => {
    set({ status: 'loading', error: null });
    try {
      const normalized = await queryClient.fetchQuery({
        queryKey: QUERY_KEYS.farmers.list(),
        queryFn: async () => {
          const data = await request<Customer[]>('/customer/all-customers');
          return (data ?? []).map((c) => ({
            ...c,
            isActive: c.isActive !== false,
          }));
        },
      });
      set({ farmers: normalized, status: 'success' });
    } catch (err: any) {
      console.error('Failed to fetch customers:', err.message);
      set({ status: 'error', error: err.message });
    }
  },

  // ── CREATE CUSTOMER ────────────────────────────────────────────────────────
  createFarmer: async (farmer) => {
    set({ status: 'loading', error: null });
    try {
      const { farmers } = get();

      const rawCode = farmer.customerCode.trim();
      const codeNum = parseInt(rawCode, 10);
      const nameStr = farmer.fullName.trim();

      const payload = {
        customerCode: rawCode,
        code: isNaN(codeNum) ? rawCode : codeNum,
        fullName: nameStr,
        name: nameStr,
        mobile: farmer.mobile.trim(),
        address: farmer.address?.trim() ?? '',
        milkType: farmer.milkType,
      };

      const res = await request<Customer>('/customer/create-new', 'POST', payload);
      const normalizedFarmer: Customer = {
        ...res,
        isActive: res?.isActive !== false,
      };

      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.farmers.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard.stats() });
      set({ farmers: [normalizedFarmer, ...farmers], status: 'success' });
      return { success: true, farmer: normalizedFarmer };
    } catch (err: any) {
      const errMsg = err.message || 'Unable to register farmer';
      set({ error: errMsg, status: 'error' });
      return { success: false, error: errMsg };
    }
  },

  addFarmer: (farmer) => get().createFarmer(farmer),

  // ── UPDATE CUSTOMER ────────────────────────────────────────────────────────
  updateFarmer: async (id, farmer) => {
    set({ status: 'loading', error: null });
    try {
      const payload = {
        fullName: farmer.fullName,
        name: farmer.fullName,
        mobile: farmer.mobile,
        address: farmer.address,
        milkType: farmer.milkType,
        bankName: farmer.bankName,
        accountNo: farmer.accountNo,
        ifscCode: farmer.ifscCode,
      };

      const res = await request<Customer>(`/customer/${id}`, 'PATCH', payload);
      
      const { farmers } = get();
      const updatedFarmers = farmers.map(f => f.id === id ? { ...f, ...res, isActive: res.isActive ?? f.isActive ?? true } : f);
      
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.farmers.all });
      set({ farmers: updatedFarmers, status: 'success' });
      return { success: true, farmer: res };
    } catch (err: any) {
      const errMsg = err.message || 'Unable to update farmer';
      set({ error: errMsg, status: 'error' });
      return { success: false, error: errMsg };
    }
  },

  // ── TOGGLE CUSTOMER STATUS ─────────────────────────────────────────────────
  toggleFarmerStatus: async (id) => {
    set({ status: 'loading', error: null });
    try {
      const res = await request<Customer>(`/customer/${id}`, 'DELETE');
      const { farmers } = get();
      const updatedFarmers = farmers.map(f => {
        if (f.id === id) {
          const nextActive = res && typeof res.isActive === 'boolean' ? res.isActive : !f.isActive;
          return { ...f, ...res, isActive: nextActive };
        }
        return f;
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.farmers.all });
      set({ farmers: updatedFarmers, status: 'success' });
      return true;
    } catch (err: any) {
      console.error('Failed to toggle status:', err.message);
      set({ status: 'error', error: err.message });
      return false;
    }
  },

  reset: () => set({ ...initialCustomerData }),
}));
