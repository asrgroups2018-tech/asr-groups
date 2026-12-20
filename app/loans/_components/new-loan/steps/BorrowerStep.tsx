'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const [newNameDraft, setNewNameDraft] = useState(newCustomerName);
  const [newPlaceDraft, setNewPlaceDraft] = useState(newCustomerPlace);
  const [newCodePrefixDraft, setNewCodePrefixDraft] = useState(newCustomerCodePrefix);
  const [newCodeValueDraft, setNewCodeValueDraft] = useState(newCustomerCodeValue);
  const [loanCodePrefixDraft, setLoanCodePrefixDraft] = useState(loanCodePrefix);
  const [loanCodeValueDraft, setLoanCodeValueDraft] = useState(loanCodeValue);

  useEffect(() => {
    setNewNameDraft(newCustomerName);
    setNewPlaceDraft(newCustomerPlace);
    setNewCodePrefixDraft(newCustomerCodePrefix);
    setNewCodeValueDraft(newCustomerCodeValue);
    setLoanCodePrefixDraft(loanCodePrefix);
    setLoanCodeValueDraft(loanCodeValue);
  }, [newCustomerName, newCustomerPlace, newCustomerCodePrefix, newCustomerCodeValue, loanCodePrefix, loanCodeValue]);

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
      setNewNameDraft(prefillName);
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
      if (!searchTerm) return;
      e.preventDefault();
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
      if (!searchTerm) return;
      e.preventDefault();
      if (isDropdownOpen && visibleMatches.length > 0) {
        const next = (activeIndex - 1 + visibleMatches.length) % visibleMatches.length;
        setActiveIndex(next);
        listRefs.current[next]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter' && isDropdownOpen && searchTerm && visibleMatches[activeIndex]) {
      e.preventDefault();
      handleSelectCustomer(visibleMatches[activeIndex]);
    } else if (e.key === 'Escape' && isDropdownOpen) {
      e.preventDefault();
      setIsDropdownOpen(false);
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      {/* Borrower Selection / Registration */}
      <div className={`${styles.nlCard} p-3 sm:p-3.5 rounded-xl space-y-2 sm:space-y-2.5 shadow-sm`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className={`${styles.nlHeading} text-xs sm:text-sm font-semibold flex items-center gap-2`}>
            <Users className="w-4 h-4 text-[#C5A059] shrink-0" /> Borrower Name
          </label>
          <button
            type="button"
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
                className={`${styles.nlCardAlt} rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs`}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className={styles.nlTextStrong}>{selectedCustomer.name}</span>
                  </span>
                  {selectedCustomer.place && (
                    <span className={`${styles.nlMuted} inline-flex items-center gap-1 text-[11px]`}>
                      <MapPin className="w-3 h-3 text-[#C5A059]" />
                      {selectedCustomer.place}
                    </span>
                  )}
                  {selectedCustomer.codeNo && (
                    <span className={`${styles.nlGoldText} font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C5A059]/12 border border-[#C5A059]/30`}>
                      {selectedCustomer.codeNo}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className={`${styles.nlGoldText} text-[11px] font-semibold hover:underline cursor-pointer`}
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
                value={newNameDraft}
                onChange={(e) => {
                  setNewNameDraft(e.target.value);
                  setNewCustomerName(e.target.value);
                }}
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
                value={newPlaceDraft}
                onChange={(e) => {
                  setNewPlaceDraft(e.target.value);
                  setNewCustomerPlace(e.target.value);
                }}
                className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className={`${styles.nlText} text-[11px] font-semibold uppercase tracking-wide font-mono`}>
                  Code No <span className={`${styles.nlMuted} font-normal normal-case`}>(Optional)</span>
                </label>
                {[newCodePrefixDraft.trim(), newCodeValueDraft.trim()].some(Boolean) ? (
                  <span className={`${styles.nlGoldText} text-[10px] font-mono px-2 py-0.5 rounded bg-[#C5A059]/15 border border-[#C5A059]/35 font-bold`}>
                    {[newCodePrefixDraft.trim(), newCodeValueDraft.trim()].filter(Boolean).join('-')}
                  </span>
                ) : (
                  <span className={`${styles.nlMuted} text-[10px] font-mono`}>Prefix - Number</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newCodePrefixDraft}
                  onChange={(e) => {
                    setNewCodePrefixDraft(e.target.value);
                    setNewCustomerCodePrefix(e.target.value);
                  }}
                  placeholder="Code prefix"
                  className={`${styles.nlInput} w-full h-10 rounded-lg px-3 py-2 text-xs sm:text-sm`}
                />
                <input
                  type="text"
                  value={newCodeValueDraft}
                  onChange={(e) => {
                    setNewCodeValueDraft(e.target.value);
                    setNewCustomerCodeValue(e.target.value);
                  }}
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

      {/* Existing offline accounts are migrated with only their opening ledger balance. */}
      {!isCreatingNewCustomer && (
        <div className={`${styles.nlCard} p-3 sm:p-3.5 rounded-xl space-y-2.5 shadow-sm`}>
          {/* Loan Code for existing borrower */}
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className={`${styles.nlHeading} text-xs sm:text-sm font-semibold flex items-center gap-1.5`}>
                Loan Code No <span className={`${styles.nlMuted} text-[11px] font-normal`}>(Optional)</span>
              </label>
              {[loanCodePrefixDraft.trim(), loanCodeValueDraft.trim()].some(Boolean) ? (
                <span className={`${styles.nlGoldText} text-[10px] font-mono px-2 py-0.5 rounded bg-[#C5A059]/15 border border-[#C5A059]/35 font-bold`}>
                  {[loanCodePrefixDraft.trim(), loanCodeValueDraft.trim()].filter(Boolean).join('-')}
                </span>
              ) : (
                <span className={`${styles.nlMuted} text-[10px] font-mono`}>Prefix - Number</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5 mt-1.5">
              <input
                type="text"
                value={loanCodePrefixDraft}
                onChange={(e) => {
                  setLoanCodePrefixDraft(e.target.value);
                  setLoanCodePrefix(e.target.value);
                }}
                placeholder="Code prefix"
                className={`${styles.nlInput} w-full h-9 rounded-lg px-3 py-1.5 text-xs sm:text-sm`}
              />
              <input
                type="text"
                value={loanCodeValueDraft}
                onChange={(e) => {
                  setLoanCodeValueDraft(e.target.value);
                  setLoanCodeValue(e.target.value);
                }}
                placeholder="Code number"
                className={`${styles.nlInput} w-full h-9 rounded-lg px-3 py-1.5 text-xs sm:text-sm`}
              />
            </div>
          </div>

          <div className={`${styles.nlDivider} pt-2.5 space-y-1.5`}>
            <label className={`${styles.nlHeading} text-xs sm:text-sm font-semibold flex items-center gap-2`}>
              <IndianRupee className="w-4 h-4 text-[#C5A059] shrink-0" /> Existing Account Opening Balance (₹)
              <span className={`${styles.nlMuted} text-[11px] font-normal`}>(Optional)</span>
            </label>
            <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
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
            <p className={`${styles.nlMuted} text-[11px] leading-snug`}>
              Interest and new-loan terms are optional when migrating an existing balance.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
