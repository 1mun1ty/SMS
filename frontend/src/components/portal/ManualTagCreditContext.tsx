"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

type CreditGetter = () => number[];

const ManualTagCreditContext = createContext<{
  setCreditGetter: (fn: CreditGetter | null) => void;
  getManualCreditStudentIds: CreditGetter;
} | null>(null);

/**
 * Live Monitor roster registers which roster students should receive face-lecture seconds
 * while their unknown-face slot is visible and teacher-tagged (server cannot infer gallery match).
 */
export function ManualTagCreditProvider({ children }: { children: ReactNode }) {
  const ref = useRef<CreditGetter>(() => []);

  const setCreditGetter = useCallback((fn: CreditGetter | null) => {
    ref.current = fn ?? (() => []);
  }, []);

  const getManualCreditStudentIds = useCallback(() => ref.current(), []);

  const value = useMemo(
    () => ({ setCreditGetter, getManualCreditStudentIds }),
    [setCreditGetter, getManualCreditStudentIds],
  );

  return (
    <ManualTagCreditContext.Provider value={value}>
      {children}
    </ManualTagCreditContext.Provider>
  );
}

export function useManualTagCredit() {
  const ctx = useContext(ManualTagCreditContext);
  if (!ctx) {
    throw new Error("useManualTagCredit must be used within ManualTagCreditProvider");
  }
  return ctx;
}

export function useOptionalManualTagCredit(): CreditGetter {
  const ctx = useContext(ManualTagCreditContext);
  return ctx?.getManualCreditStudentIds ?? (() => []);
}
