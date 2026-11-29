import React, { useState, useEffect, useRef } from 'react';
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
import { useBillingStore, useBillingSettlementStore } from '../../../store';
import type { BillingFarmerItem } from '../billing.types';

export const FarmerSelector: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedFarmer = useBillingStore((state) => state.selectedFarmer);
  const setLegacySelectedFarmer = useBillingStore((state) => state.setSelectedFarmer);
  const setSettlementFarmer = useBillingSettlementStore((state) => state.setSelectedFarmer);

  const setSelectedFarmer = (farmer: BillingFarmerItem | null) => {
    setLegacySelectedFarmer(farmer);
    setSettlementFarmer(farmer);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasQuery = debouncedSearch.length > 0;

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
    enabled: hasQuery,
  });

  const farmers = data?.farmers || [];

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
          Select Farmer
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
          placeholder="Search farmer by code, name, or mobile..."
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
            {isLoading ? (
              <div className="py-6 text-center text-xs text-gray-500">
                <Loader2 className="w-5 h-5 animate-spin text-[#0052cc] mx-auto mb-1.5" />
                <span>Searching farmers...</span>
              </div>
            ) : isError ? (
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
                No farmers matched "{debouncedSearch}".
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {farmers.map((farmer) => {
                  const isSelected = selectedFarmer?.id === farmer.id;
                  const hasFeedDue = Number(farmer.outstandingFeedAmount) > 0;
                  const hasAdvDue = Number(farmer.outstandingAdvanceAmount) > 0;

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

                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className={hasFeedDue ? 'text-amber-700 font-semibold' : 'text-gray-400'}>
                          Feed: ₹{farmer.outstandingFeedAmount}
                        </span>
                        <span className={hasAdvDue ? 'text-rose-700 font-semibold' : 'text-gray-400'}>
                          Adv: ₹{farmer.outstandingAdvanceAmount}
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
            <span className="font-mono text-[11px] text-amber-700 font-semibold">
              Feed Due: ₹{selectedFarmer.outstandingFeedAmount}
            </span>
            <span className="font-mono text-[11px] text-rose-700 font-semibold">
              Adv Due: ₹{selectedFarmer.outstandingAdvanceAmount}
            </span>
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
