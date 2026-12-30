'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Users,
  IndianRupee,
  Check,
  Search,
  X,
  MapPin,
  UserPlus,
} from 'lucide-react';
import { Customer } from '@/lib/types';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AmountInput } from '@/components/ui/AmountInput';
import { FloatingPopover } from '@/components/ui/FloatingPopover';
import { CustomSelect } from '@/components/ui/CustomSelect';
import styles from '../NewLoanModal.module.css';

interface BorrowerStepProps {
  customers: Customer[];
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  customerSearch: string;
  setCustomerSearch: (search: string) => void;
  isCreatingNewCustomer: boolean;
  setIsCreatingNewCustomer: (creating: boolean) => void;
  newCustomerName: string;
  setNewCustomerName: (name: string) => void;
  newCustomerPlace: string;
  setNewCustomerPlace: (place: string) => void;
  newCustomerCodePrefix: string;
  setNewCustomerCodePrefix: (code: string) => void;
  newCustomerCodeValue: string;
  setNewCustomerCodeValue: (code: string) => void;
  // Loan code for existing borrower (each loan gets its own code)
  loanCodePrefix: string;
  setLoanCodePrefix: (v: string) => void;
  loanCodeValue: string;
  setLoanCodeValue: (v: string) => void;
  openingBalance: number;
  setOpeningBalance: (amount: number) => void;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  setOpeningBalanceType: (type: 'DEBIT' | 'CREDIT') => void;
}

export const BorrowerStep: React.FC<BorrowerStepProps> = ({
  customers,
  selectedCustomerId,
  setSelectedCustomerId,
  customerSearch,
  setCustomerSearch,
  isCreatingNewCustomer,
  setIsCreatingNewCustomer,
  newCustomerName,
  setNewCustomerName,
  newCustomerPlace,
  setNewCustomerPlace,
  newCustomerCodePrefix,
  setNewCustomerCodePrefix,
  newCustomerCodeValue,
  setNewCustomerCodeValue,
  loanCodePrefix,
  setLoanCodePrefix,
  loanCodeValue,
  setLoanCodeValue,
  openingBalance,
  setOpeningBalance,
  openingBalanceType,
  setOpeningBalanceType,
}) => {
  const { theme } = useTheme();
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const borrowerAnchorRef = useRef<HTMLDivElement>(null);
  const borrowerInputRef = useRef<HTMLInputElement>(null);
  const listRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [searchDraft, setSearchDraft] = useState(customerSearch);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );

  const searchTerm = searchDraft.trim().toLowerCase();
  const filteredCustomers = useMemo(() => {
    const sorted = [...customers].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );
    if (!searchTerm) return sorted;

    return sorted
      .filter((c) => (
        c.name.toLowerCase().includes(searchTerm) ||
        (c.place && c.place.toLowerCase().includes(searchTerm)) ||
        (c.codeNo && c.codeNo.toLowerCase().includes(searchTerm))
      ))
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(searchTerm);
        const bStarts = b.name.toLowerCase().startsWith(searchTerm);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
  }, [customers, searchTerm]);

  const visibleMatches = useMemo(() => filteredCustomers.slice(0, 30), [filteredCustomers]);

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomerId(customer.id);
    setSearchDraft(customer.name);
    setCustomerSearch(customer.name);
    setIsDropdownOpen(false);
  };

  const handleSwitchToNewBorrower = (prefillName?: string) => {
    setIsCreatingNewCustomer(true);
    setSelectedCustomerId('');
    setCustomerSearch('');
    setSearchDraft('');
    setIsDropdownOpen(false);
    if (prefillName) {
      setNewCustomerName(prefillName);
    }
  };

  const handleClearSelection = () => {
    setSearchDraft('');
    setCustomerSearch('');
    setSelectedCustomerId('');
    setActiveIndex(0);
    setIsDropdownOpen(false);
    borrowerInputRef.current?.focus();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!searchTerm || selectedCustomerId) return;
      e.preventDefault();
      e.stopPropagation();
      if (!isDropdownOpen) {
        setIsDropdownOpen(true);
        setActiveIndex(0);
        return;
      }
      if (visibleMatches.length > 0) {
        const next = (activeIndex + 1) % visibleMatches.length;
        setActiveIndex(next);
        listRefs.current[next]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      if (!searchTerm || selectedCustomerId) return;
      e.preventDefault();
      e.stopPropagation();
      if (isDropdownOpen && visibleMatches.length > 0) {
        const next = (activeIndex - 1 + visibleMatches.length) % visibleMatches.length;
        setActiveIndex(next);
        listRefs.current[next]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter' && isDropdownOpen && !selectedCustomerId && searchTerm && visibleMatches[activeIndex]) {
      e.preventDefault();
      e.stopPropagation();
      handleSelectCustomer(visibleMatches[activeIndex]);
    } else if (e.key === 'Escape' && isDropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsDropdownOpen(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Borrower Selection / Registration */}
      <div className={`${styles.nlCard} p-3 sm:p-3.5 rounded-xl space-y-2.5 shadow-sm`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`${styles.nlCodeBadge} w-7 h-7 rounded-lg flex items-center justify-center shrink-0`}>
              <Users className="w-3.5 h-3.5" />
            </div>
            <div>
              <label className={`${styles.nlHeading} text-xs sm:text-sm font-bold font-serif block leading-tight`}>
                Borrower Details
              </label>
              <span className={`${styles.nlMuted} text-[10px] block`}>
                {isCreatingNewCustomer ? 'Register a new borrower profile' : 'Search existing borrower or register new'}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-wizard-skip="true"
            onClick={() => {
              if (isCreatingNewCustomer) {
                setIsCreatingNewCustomer(false);
              } else {
                handleSwitchToNewBorrower();
              }
            }}
            className={`${styles.nlPillBtn} text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg cursor-pointer whitespace-nowrap`}
          >
            {isCreatingNewCustomer ? '← Existing Borrower' : '+ Register New Borrower'}
          </button>
        </div>

        {!isCreatingNewCustomer ? (
          <div className="space-y-2 relative">
            <div ref={borrowerAnchorRef} className="relative flex items-center">
              <Search
                className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                  isDropdownOpen || selectedCustomerId ? 'text-[#C5A059]' : styles.nlMuted
                }`}
              />
              <input
                ref={borrowerInputRef}
                type="text"
                role="combobox"
                aria-expanded={isDropdownOpen && Boolean(searchTerm) && !selectedCustomerId}
                aria-controls="borrower-search-listbox"
                aria-autocomplete="list"
                placeholder="Type borrower name, city, or code to search..."
                value={searchDraft}
                onFocus={() => {
                  setActiveIndex(0);
                  if (!selectedCustomerId && searchDraft.trim().length > 0) {
                    setIsDropdownOpen(true);
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchDraft(val);
                  setCustomerSearch(val);
                  setSelectedCustomerId('');
                  setActiveIndex(0);
                  setIsDropdownOpen(val.trim().length > 0);
                }}
                onKeyDown={handleSearchKeyDown}
                onBlur={() => setCustomerSearch(searchDraft)}
                className={`${styles.nlInput} w-full h-10 rounded-xl pl-10 ${
                  selectedCustomerId ? 'pr-32 sm:pr-36' : searchDraft ? 'pr-10' : 'pr-4'
                } py-2 text-sm font-medium ${selectedCustomerId ? styles.nlInputFocused : ''}`}
              />

              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 shrink-0">
                {selectedCustomerId && (
                  <span className={`${styles.nlStatusOk} text-[10px] font-mono font-bold border px-2 py-0.5 rounded-md flex items-center gap-1`}>
                    <Check className="w-3 h-3 shrink-0" /> Selected
                  </span>
                )}
                {searchDraft && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className={`${styles.nlIconBtn} hover:text-rose-500 p-1 rounded-md cursor-pointer`}
                    title="Clear search"
                    aria-label="Clear borrower search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {selectedCustomer && (
              <div
                className={`${styles.nlCardHighlight} rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs`}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Check className={`w-3.5 h-3.5 shrink-0 ${styles.nlEmeraldText}`} />
                    <span className={`${styles.nlTextStrong} font-serif text-xs sm:text-sm`}>{selectedCustomer.name}</span>
                  </span>
                  {selectedCustomer.place && (
                    <span className={`${styles.nlMuted} inline-flex items-center gap-1 text-[11px]`}>
                      <MapPin className={`w-3 h-3 ${styles.nlGoldText}`} />
                      {selectedCustomer.place}
                    </span>
                  )}
                  {selectedCustomer.codeNo && (
                    <span className={`${styles.nlCodeBadge} font-mono text-[10px] font-bold px-2 py-0.5 rounded`}>
                      {selectedCustomer.codeNo}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className={`${styles.nlPillBtn} px-2 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer`}
                >
                  Change
                </button>
              </div>
            )}

            {/* Quick dropdown matching */}
            {isDropdownOpen && !selectedCustomerId && Boolean(searchTerm) && (
              <FloatingPopover
                anchorRef={borrowerAnchorRef}
                open={isDropdownOpen && !selectedCustomerId && Boolean(searchTerm)}
                onClose={() => setIsDropdownOpen(false)}
                className={`${styles.nlPopover} rounded-xl overflow-hidden`}
              >
                <div
                  className="px-3 py-2 text-[10px] font-mono uppercase tracking-wider flex items-center justify-between border-b"
                  style={{ borderColor: 'var(--nl-border-subtle)' }}
                >
                  <span className={styles.nlMuted}>
                    {filteredCustomers.length} {filteredCustomers.length === 1 ? 'match' : 'matches'}
                  </span>
                  <span className={styles.nlMuted}>↑↓ Navigate · ↵ Select</span>
                </div>

                <div id="borrower-search-listbox" role="listbox" className="max-h-60 overflow-y-auto">
                  {visibleMatches.length > 0 ? (
                    visibleMatches.map((c, index) => {
                      const isCurrent = c.id === selectedCustomerId;
                      const isHighlighted = index === activeIndex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          ref={(el) => {
                            listRefs.current[index] = el;
                          }}
                          onMouseEnter={() => setActiveIndex(index)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectCustomer(c)}
                          className={`${styles.nlSearchItem} ${
                            isHighlighted ? styles.nlSearchItemActive : ''
                          } w-full px-3 py-2.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer`}
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-bold truncate">{c.name}</span>
                            {c.place && (
                              <span className={`${styles.nlMuted} inline-flex items-center gap-0.5 text-[11px]`}>
                                · {c.place}
                              </span>
                            )}
                            {c.codeNo && (
                              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#C5A059]/12 text-[#C5A059] border border-[#C5A059]/25">
                                {c.codeNo}
                              </span>
                            )}
                          </div>
                          <div className="shrink-0 flex items-center gap-1.5">
                            {isCurrent ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              isHighlighted && (
                                <span className="text-[10px] font-mono opacity-80">Select ↵</span>
                              )
                            )}
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="p-4 text-center space-y-2.5">
                      <p className={`${styles.nlMuted} text-xs`}>
                        No borrower found matching &ldquo;{searchDraft}&rdquo;
                      </p>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSwitchToNewBorrower(searchDraft.trim())}
                        className={`${styles.nlPillBtn} inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Register &ldquo;{searchDraft.trim()}&rdquo; as New Borrower
                      </button>
                    </div>
                  )}
                </div>
              </FloatingPopover>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className={`${styles.nlText} text-[11px] font-semibold uppercase tracking-wide block mb-1.5 font-mono`}>
                Borrower Client Name *
              </label>
              <input
                type="text"
                placeholder="Enter borrower or business name"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
              />
            </div>
            <div>
              <label className={`${styles.nlText} text-[11px] font-semibold uppercase tracking-wide block mb-1.5 font-mono`}>
                Place / City
              </label>
              <input
                type="text"
                placeholder="Enter city or branch place"
                value={newCustomerPlace}
                onChange={(e) => setNewCustomerPlace(e.target.value)}
                className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className={`${styles.nlText} text-[11px] font-semibold uppercase tracking-wide font-mono`}>
                  Code No <span className={`${styles.nlMuted} font-normal normal-case`}>(Optional)</span>
                </label>
                {[newCustomerCodePrefix.trim(), newCustomerCodeValue.trim()].some(Boolean) ? (
                  <span className={`${styles.nlCodeBadge} text-[10px] font-mono px-2 py-0.5 rounded font-bold`}>
                    {[newCustomerCodePrefix.trim(), newCustomerCodeValue.trim()].filter(Boolean).join('-')}
                  </span>
                ) : (
                  <span className={`${styles.nlMuted} text-[10px] font-mono`}>Prefix - Number</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newCustomerCodePrefix}
                  onChange={(e) => setNewCustomerCodePrefix(e.target.value)}
                  placeholder="Code prefix"
                  className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
                />
                <input
                  type="text"
                  value={newCustomerCodeValue}
                  onChange={(e) => setNewCustomerCodeValue(e.target.value)}
                  placeholder="Code number"
                  className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={`${styles.nlText} text-[11px] font-semibold uppercase tracking-wide block mb-1.5 font-mono`}>
                Opening Balance (₹) <span className={`${styles.nlMuted} font-normal normal-case`}>(Optional)</span>
              </label>
              <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                <div className="min-w-0 flex-1">
                  <AmountInput
                    value={openingBalance}
                    onChange={setOpeningBalance}
                    placeholder="0"
                    theme={theme}
                    size="md"
                    showWords
                    inputClassName="rounded-lg"
                  />
                </div>
                <div className="w-full sm:w-[140px] shrink-0">
                  <CustomSelect
                    value={openingBalanceType}
                    options={[
                      { value: 'DEBIT', label: 'Debit (Dr)' },
                      { value: 'CREDIT', label: 'Credit (Cr)' },
                    ]}
                    onChange={(val) => setOpeningBalanceType(val as 'DEBIT' | 'CREDIT')}
                    size="sm"
                    className="w-full"
                    buttonClassName={`h-[42px] ${styles.selectTrigger}`}
                    menuClassName="w-full min-w-[130px]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Loan Code & Existing Account Balance */}
      {!isCreatingNewCustomer && (
        <div className={`${styles.nlCard} p-3 sm:p-3.5 rounded-xl space-y-2.5 shadow-sm`}>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            {/* Loan Code for existing borrower */}
            <div className="sm:col-span-5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold`}>
                  Loan Code <span className={`${styles.nlMuted} normal-case font-normal text-[10px]`}>(Opt.)</span>
                </label>
                {[loanCodePrefix.trim(), loanCodeValue.trim()].some(Boolean) ? (
                  <span className={`${styles.nlCodeBadge} text-[10px] font-mono px-2 py-0.5 rounded font-bold`}>
                    {[loanCodePrefix.trim(), loanCodeValue.trim()].filter(Boolean).join('-')}
                  </span>
                ) : (
                  <span className={`${styles.nlMuted} text-[10px] font-mono`}>Prefix - No.</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={loanCodePrefix}
                  onChange={(e) => setLoanCodePrefix(e.target.value)}
                  placeholder="Prefix"
                  className={`${styles.nlInput} w-full h-10 rounded-lg px-2.5 text-xs sm:text-sm font-mono`}
                />
                <input
                  type="text"
                  value={loanCodeValue}
                  onChange={(e) => setLoanCodeValue(e.target.value)}
                  placeholder="Number"
                  className={`${styles.nlInput} w-full h-10 rounded-lg px-2.5 text-xs sm:text-sm font-mono`}
                />
              </div>
            </div>

            {/* Existing Account Opening Balance */}
            <div className="sm:col-span-7 space-y-1.5">
              <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold flex items-center gap-1.5`}>
                <IndianRupee className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                <span>Opening Balance</span>
                <span className={`${styles.nlMuted} normal-case font-normal text-[10px]`}>(Optional)</span>
              </label>
              <div className="flex flex-col sm:flex-row sm:items-start gap-2">
                <div className="min-w-0 flex-1">
                  <AmountInput
                    value={openingBalance}
                    onChange={setOpeningBalance}
                    placeholder="0"
                    theme={theme}
                    size="md"
                    showWords={true}
                    deferChange
                  />
                </div>
                <div className="w-full sm:w-[130px] shrink-0">
                  <CustomSelect
                    value={openingBalanceType}
                    options={[
                      { value: 'DEBIT', label: 'Debit (Dr)' },
                      { value: 'CREDIT', label: 'Credit (Cr)' },
                    ]}
                    onChange={(val) => setOpeningBalanceType(val as 'DEBIT' | 'CREDIT')}
                    size="sm"
                    className="w-full"
                    buttonClassName={`h-10 ${styles.selectTrigger}`}
                    menuClassName="w-full min-w-[130px]"
                  />
                </div>
              </div>
              <p className={`${styles.nlMuted} text-[10px] leading-snug`}>
                Use opening balance when migrating an existing account.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
