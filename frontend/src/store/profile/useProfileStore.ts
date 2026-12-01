import { create } from 'zustand';
import { request } from '../../utils/api';
import type { StoreStatus } from '../utils/asyncHelper';
import { useAuthStore } from '../auth/useAuthStore';
import { queryClient } from '../../lib/queryClient';
import { QUERY_KEYS } from '../../queries/keys';

export interface AdminProfile {
  id: string;
  ownerName: string;
  mobile: string;
  dairyName: string;
  village: string;
  taluka: string;
  district: string;
  state: string;
  collectionType: 'FIXED_RATE' | 'FAT_BASED' | 'FAT_SNF_BASED';
  milkType: 'COW' | 'BUFFALO';
  collectionShift: 'MORNING' | 'EVENING' | 'BOTH';
  morningShiftStart?: string;
  morningShiftEnd?: string;
  eveningShiftStart?: string;
  eveningShiftEnd?: string;
  paymentPeriod: 'DAILY' | 'WEEKLY' | 'TEN_DAY' | 'BIWEEKLY' | 'MONTHLY';
  gstin?: string;
  logoUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileState {
  // Data
  profile: AdminProfile | null;

  // Status
  status: StoreStatus;
  error: string | null;

  // Actions
  fetchProfile: () => Promise<void>;
  updateProfile: (data: Partial<AdminProfile>) => Promise<boolean>;
  reset: () => void;
}

const initialProfileData = {
  profile: null,
  status: 'idle' as StoreStatus,
  error: null,
};

export const useProfileStore = create<ProfileState>((set, get) => ({
  ...initialProfileData,

  fetchProfile: async () => {
    set({ status: 'loading', error: null });
    try {
      const data = await queryClient.fetchQuery({
        queryKey: QUERY_KEYS.profile.current(),
        queryFn: () => request<AdminProfile>('/admin/profile'),
      });
      set({ profile: data, status: 'success' });
    } catch (err: any) {
      console.error('Failed to fetch admin profile:', err.message);
      set({ status: 'error', error: err.message });
    }
  },

  updateProfile: async (payload: Partial<AdminProfile>) => {
    set({ status: 'loading', error: null });
    try {
      const updated = await request<AdminProfile>('/admin/profile', 'PATCH', payload);
      queryClient.setQueryData(QUERY_KEYS.profile.current(), updated);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.profile.current() });
      set({ profile: { ...(get().profile || {}), ...updated }, status: 'success' });

      // Synchronize with auth store user in memory
      const authUser = useAuthStore.getState().user;
      if (authUser) {
        const mergedUser = { ...authUser, ...updated };
        useAuthStore.setState({ user: mergedUser as any });
      }

      return true;
    } catch (err: any) {
      console.error('Failed to update admin profile:', err.message);
      set({ status: 'error', error: err.message || 'Failed to update profile' });
      return false;
    }
  },

  reset: () => set({ ...initialProfileData }),
}));
