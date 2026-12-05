import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  Users,
  CheckCircle,
  AlertTriangle,
  Phone,
  Loader2,
  X,
} from 'lucide-react';
import { QUERY_KEYS } from '../../../queries/keys';
import { billingApi } from '../billing.api';
import { useBillingStore, useBillingSettlementStore, useFarmerStore, useTranslation } from '../../../store';
import type { BillingFarmerItem } from '../billing.types';

export const FarmerSelector: React.FC = () => {
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const cachedFarmers = useFarmerStore((state) => state.farmers);
  const selectedFarmer = useBillingStore((state) => state.selectedFarmer);
  const setLegacySelectedFarmer = useBillingStore((state) => state.setSelectedFarmer);
  const setSettlementFarmer = useBillingSettlementStore((state) => state.setSelectedFarmer);

  const setSelectedFarmer = (farmer: BillingFarmerItem | null) => {
    setLegacySelectedFarmer(farmer);
    setSettlementFarmer(farmer);
  };

  const hasCachedFarmers = cachedFarmers.length > 0;

  useEffect(() => {
    if (hasCachedFarmers) {
      setDebouncedSearch(searchInput.trim());
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, hasCachedFarmers]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const queryText = searchInput.trim();
  const hasQuery = queryText.length > 0;

  // Instant in-memory search when farmers are already in store cache
  const localMatches: BillingFarmerItem[] = useMemo(() => {
    if (!hasCachedFarmers || !hasQuery) return [];
    const q = queryText.toLowerCase();
    return cachedFarmers
      .filter(
        (f) =>
          String(f.code).includes(q) ||
          f.name.toLowerCase().includes(q) ||
          f.mobile.includes(q)
      )
      .slice(0, 15)
      .map((f) => ({
        id: f.id,
        code: f.code,
        name: f.name,
        mobile: f.mobile,
        isActive: f.isActive,
        outstandingFeedAmount: '0.00',
        outstandingAdvanceAmount: Number(f.advanceBalance || 0).toFixed(2),
      }));
  }, [cachedFarmers, hasCachedFarmers, hasQuery, queryText]);

  // Fallback API search only if store cache is empty
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: QUERY_KEYS.billing.farmers({
      search: debouncedSearch,
      page: 1,
      limit: 15,
    }),
    queryFn: () =>
      billingApi.getFarmers({
        search: debouncedSearch,
        page: 1,
        limit: 15,
      }),
    enabled: !hasCachedFarmers && debouncedSearch.length > 0,
    staleTime: 30_000,
  });

  const farmers = hasCachedFarmers ? localMatches : data?.farmers || [];

  const handleSelect = (farmer: BillingFarmerItem) => {
    setSelectedFarmer(farmer);
    setSearchInput('');
    setDebouncedSearch('');
    setIsDropdownOpen(false);
  };

  return (
    <div className="space-y-3" ref={containerRef}>
      {/* Header */}
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-[#0052cc]" />
        <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
          {t('billing', 'selectFarmer')}
        </span>
      </div>

      {/* Searchable Field */}
      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
        <input
          type="text"
          value={searchInput}
          onFocus={() => setIsDropdownOpen(true)}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setIsDropdownOpen(true);
          }}
          placeholder={t('billing', 'searchFarmerPlaceholder')}
          className="w-full light-input rounded-xl text-xs sm:text-sm py-2.5 pl-10 pr-9 bg-white"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setDebouncedSearch('');
            }}
            aria-label="Clear search"
            className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Search Results Dropdown */}
        {isDropdownOpen && hasQuery && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-xl shadow-lg z-30 max-h-72 overflow-y-auto">
            {!hasCachedFarmers && isLoading ? (
              <div className="py-6 text-center text-xs text-gray-500">
                <Loader2 className="w-5 h-5 animate-spin text-[#0052cc] mx-auto mb-1.5" />
                <span>Searching farmers...</span>
              </div>
            ) : !hasCachedFarmers && isError ? (
              <div className="p-3 bg-red-50 text-red-800 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{(error as any)?.message || 'Failed to search farmers.'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="px-2.5 py-1 bg-white border border-red-200 rounded-lg font-bold hover:bg-red-100 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : farmers.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-500">
                No farmers matched "{queryText}".
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {farmers.map((farmer) => {
                  const isSelected = selectedFarmer?.id === farmer.id;

                  return (
                    <li
                      key={farmer.id}
                      onClick={() => handleSelect(farmer)}
                      className={`px-3.5 py-2.5 cursor-pointer transition flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isSelected ? 'bg-blue-50/80' : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {isSelected && (
                          <CheckCircle className="w-3.5 h-3.5 text-[#0052cc] shrink-0" />
                        )}
                        <span className="font-mono font-bold text-[#0052cc]">#{farmer.code}</span>
                        <span className="font-bold text-[#091e42]">{farmer.name}</span>
                        <span className="text-gray-500 font-mono inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-400" />
                          {farmer.mobile}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Selected Farmer Summary */}
      {selectedFarmer && (
        <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle className="w-4 h-4 text-[#0052cc] shrink-0" />
            <span className="font-mono font-bold text-[#0052cc]">#{selectedFarmer.code}</span>
            <span className="font-bold text-[#091e42]">{selectedFarmer.name}</span>
            <span className="text-gray-500 font-mono">({selectedFarmer.mobile})</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedFarmer(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-blue-200 text-[#0052cc] hover:bg-blue-100 font-semibold cursor-pointer"
            >
              <X className="w-3 h-3" />
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
