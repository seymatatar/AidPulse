// components/AppStateProvider.tsx
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  POOL_VAULT_WALLET,
  allocateFromPool,
  createLiveLot,
  getSpendableSol,
  reconcileLotsWithVault,
} from "@/lib/allocation";
import {
  DEMO_FAVOR_LATEST_DONOR,
  SOL_TRY_RATE,
  VAULT_PUBKEY,
} from "@/lib/constants";
import { shortAddress } from "@/lib/format";
import {
  getSessionServerSnapshot,
  getSessionSnapshot,
  getSharedServerSnapshot,
  getSharedSnapshot,
  mutateShared,
  setSession,
  subscribeSession,
  subscribeShared,
  subscribeSignals,
} from "@/lib/liveStore";
import type {
  AllocationSlice,
  AuditStats,
  DonorNotification,
  PaymentRecord,
  PoolCategory,
  PoolLot,
  Supplier,
  UserRole,
  UserSession,
} from "@/types";

/** Bir ödeme akışı boyunca lot eşitlemesinin durdurulacağı azami süre */
const PAYMENT_LOCK_MS = 120_000;

/* -------------------------------------------------------------------------- */
/*  Tipler                                                                    */
/* -------------------------------------------------------------------------- */

export interface RegisterSupplierInput {
  businessName: string;
  vkn: string;
  city: string;
  district: string;
  sector: PoolCategory;
}

export type RegisterSupplierResult =
  | { ok: true; supplier: Supplier }
  | { ok: false; error: string };

export interface LiveDonationInput {
  walletAddress: string;
  amountSol: number;
  txSignature: string;
}

export interface ApprovedPaymentInput {
  supplier: Supplier;
  amountSol: number;
  receiptMerchant: string;
  txSignature: string;
  receiptHash: string;
}

interface AppState {
  /* Oturum / gezinme (pencereye özel) */
  session: UserSession;
  showPortal: boolean;
  goHome: () => void;
  enterPortal: () => void;
  loginOpen: boolean;
  loginInitialRole: UserRole | null;
  openLogin: (initialRole?: UserRole) => void;
  closeLogin: () => void;
  login: (session: NonNullable<UserSession>) => void;
  logout: () => void;

  /* Zincir (Devnet) */
  vaultSol: number | null;
  /** Havuz cüzdanının harcanabilir bakiyesi (rent/ücret rezervi düşülmüş) */
  poolSpendableSol: number;
  vaultConfigured: boolean;
  balanceError: boolean;
  refreshVaultBalance: () => Promise<void>;
  supplierBalances: Record<string, number>;
  refreshSupplierBalances: () => Promise<void>;

  /* Pencereler arası paylaşılan veri */
  lots: PoolLot[];
  suppliers: Supplier[];
  notifications: DonorNotification[];
  payments: PaymentRecord[];
  stats: AuditStats;

  /* Eylemler */
  registerSupplier: (input: RegisterSupplierInput) => RegisterSupplierResult;
  addLiveDonation: (input: LiveDonationInput) => void;
  recordApprovedPayment: (input: ApprovedPaymentInput) => PaymentRecord | null;
  recordRejectedAudit: (blockedTry: number) => void;
  /** Ödeme akışı başlarken çağrılır: lot/havuz eşitlemesini geçici durdurur */
  beginPaymentFlow: () => void;
  /** Ödeme akışı bitince çağrılır: kilidi kaldırıp lotları havuzla eşitler */
  endPaymentFlow: () => void;
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

const AppStateContext = createContext<AppState | null>(null);

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState yalnızca AppStateProvider içinde kullanılabilir.");
  }
  return ctx;
}

/* -------------------------------------------------------------------------- */
/*  Provider                                                                  */
/* -------------------------------------------------------------------------- */

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();

  // Paylaşılan veri (localStorage + BroadcastChannel) ve pencereye özel oturum
  const shared = useSyncExternalStore(
    subscribeShared,
    getSharedSnapshot,
    getSharedServerSnapshot,
  );
  const session = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getSessionServerSnapshot,
  );

  const [showHome, setShowHome] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginInitialRole, setLoginInitialRole] = useState<UserRole | null>(null);

  const [vaultSol, setVaultSol] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState(false);
  const [supplierBalances, setSupplierBalances] = useState<
    Record<string, number>
  >({});

  const vaultSolRef = useRef<number | null>(null);

  const suppliers = shared.suppliers;
  const suppliersRef = useRef<Supplier[]>([]);
  useEffect(() => {
    suppliersRef.current = suppliers;
  }, [suppliers]);

  /* ----------------------------- Oturum / gezinme ----------------------------- */

  const login = useCallback((next: NonNullable<UserSession>) => {
    setSession(next);
    setShowHome(false);
    setLoginOpen(false);
  }, []);

  const logout = useCallback(() => {
    setSession(null);
    setShowHome(false);
  }, []);

  const goHome = useCallback(() => setShowHome(true), []);
  const enterPortal = useCallback(() => setShowHome(false), []);

  const openLogin = useCallback((initialRole?: UserRole) => {
    setLoginInitialRole(initialRole ?? null);
    setLoginOpen(true);
  }, []);
  const closeLogin = useCallback(() => setLoginOpen(false), []);

  /* ------------------- Lot ↔ Devnet havuz bakiyesi eşitlemesi ------------------- */

  const reconcilePool = useCallback(() => {
    const vaultBalance = vaultSolRef.current;
    if (vaultBalance === null) return;

    const snapshot = getSharedSnapshot();
    const now = Date.now();
    if (snapshot.paymentLockUntil > now) return;
    if (!reconcileLotsWithVault(snapshot.lots, vaultBalance, now).changed) return;

    mutateShared((state) => {
      const stamp = Date.now();
      if (state.paymentLockUntil > stamp) return { state };
      const result = reconcileLotsWithVault(state.lots, vaultBalance, stamp);
      return result.changed
        ? { state: { ...state, lots: result.lots } }
        : { state };
    });
  }, []);

  const applyVaultBalance = useCallback(
    (sol: number) => {
      vaultSolRef.current = sol;
      setVaultSol(sol);
      //reconcilePool();
    },
    [],
  );

  const beginPaymentFlow = useCallback(() => {
    mutateShared((state) => ({
      state: { ...state, paymentLockUntil: Date.now() + PAYMENT_LOCK_MS },
    }));
  }, []);

  const endPaymentFlow = useCallback(() => {
    mutateShared((state) =>
      state.paymentLockUntil === 0
        ? { state }
        : { state: { ...state, paymentLockUntil: 0 } },
    );
    reconcilePool();
  }, [reconcilePool]);

  /* ----------------------------- Havuz (kasa) bakiyesi ----------------------------- */

  useEffect(() => {
    if (!VAULT_PUBKEY) return;
    let cancelled = false;

    connection
      .getBalance(VAULT_PUBKEY, "confirmed")
      .then((lamports) => {
        if (cancelled) return;
        applyVaultBalance(lamports / LAMPORTS_PER_SOL);
        setBalanceError(false);
      })
      .catch(() => {
        if (!cancelled) setBalanceError(true);
      });

    let subscriptionId: number | null = null;
    try {
      subscriptionId = connection.onAccountChange(
        VAULT_PUBKEY,
        (info) => applyVaultBalance(info.lamports / LAMPORTS_PER_SOL),
        "confirmed",
      );
    } catch {
      subscriptionId = null;
    }

    return () => {
      cancelled = true;
      if (subscriptionId !== null) {
        connection
          .removeAccountChangeListener(subscriptionId)
          .catch(() => undefined);
      }
    };
  }, [connection, applyVaultBalance]);

  const refreshVaultBalance = useCallback(async () => {
    if (!VAULT_PUBKEY) return;
    try {
      const lamports = await connection.getBalance(VAULT_PUBKEY, "confirmed");
      applyVaultBalance(lamports / LAMPORTS_PER_SOL);
      setBalanceError(false);
    } catch {
      setBalanceError(true);
    }
  }, [connection, applyVaultBalance]);

  /* ------------------------- Tedarikçi bakiyeleri (zincir) ------------------------- */

  const setSupplierBalance = useCallback(
    (walletAddress: string, balanceSol: number) => {
      setSupplierBalances((prev) => ({ ...prev, [walletAddress]: balanceSol }));
    },
    [],
  );

  const supplierAddressKey = suppliers
    .map((supplier) => supplier.walletAddress)
    .join(",");

  useEffect(() => {
    if (!supplierAddressKey) return;
    const subscriptionIds: number[] = [];

    for (const address of supplierAddressKey.split(",")) {
      try {
        const id = connection.onAccountChange(
          new PublicKey(address),
          (info) => setSupplierBalance(address, info.lamports / LAMPORTS_PER_SOL),
          "confirmed",
        );
        subscriptionIds.push(id);
      } catch {
        // abonelik kurulamazsa periyodik/elle yenileme devrede kalır
      }
    }

    return () => {
      for (const id of subscriptionIds) {
        connection.removeAccountChangeListener(id).catch(() => undefined);
      }
    };
  }, [connection, supplierAddressKey, setSupplierBalance]);

  const refreshSupplierBalances = useCallback(async () => {
    const list = suppliersRef.current;
    if (list.length === 0) return;
    try {
      const keys = list.map((supplier) => new PublicKey(supplier.walletAddress));
      const infos = await connection.getMultipleAccountsInfo(keys, "confirmed");
      setSupplierBalances((prev) => {
        const next = { ...prev };
        list.forEach((supplier, index) => {
          const info = infos[index];
          next[supplier.walletAddress] = info
            ? info.lamports / LAMPORTS_PER_SOL
            : 0;
        });
        return next;
      });
    } catch {
      // RPC hatasında mevcut değerler korunur
    }
  }, [connection]);

  /* Başka pencerede ödeme yapıldığında (PAYMENT_RECEIVED) bakiyeleri tazele */
  useEffect(() => {
    return subscribeSignals((signal) => {
      if (signal.type === "PAYMENT_RECEIVED") {
        void refreshVaultBalance();
        void refreshSupplierBalances();
      }
    });
  }, [refreshVaultBalance, refreshSupplierBalances]);

  /* ------------------------------ Veri eylemleri ------------------------------ */

  const registerSupplier = useCallback(
    (input: RegisterSupplierInput): RegisterSupplierResult => {
      const out: { result: RegisterSupplierResult } = {
        result: { ok: false, error: "Kayıt yapılamadı." },
      };

      mutateShared((state) => {
        if (state.suppliers.some((supplier) => supplier.vkn === input.vkn)) {
          out.result = {
            ok: false,
            error: "Bu VKN ile kayıtlı bir işletme zaten var. Giriş yapın.",
          };
          return { state };
        }

        // GERÇEK bir Devnet cüzdanı üretilir (demo: gizli anahtar saklanmaz)
        const walletAddress = Keypair.generate().publicKey.toBase58();
        const supplier: Supplier = {
          id: newId("sup"),
          businessName: input.businessName,
          vkn: input.vkn,
          sector: input.sector,
          city: input.city,
          district: input.district,
          walletAddress,
          qrPayload: `aidpulse:pay:${walletAddress}`,
          isVerified: true,
          createdAt: new Date().toISOString(),
        };
        out.result = { ok: true, supplier };
        return {
          state: { ...state, suppliers: [supplier, ...state.suppliers] },
        };
      });

      return out.result;
    },
    [],
  );

  const addLiveDonation = useCallback(
    (input: LiveDonationInput) => {
      mutateShared((state) => {
        const lot = createLiveLot({
          id: newId("lot"),
          donorWallet: input.walletAddress,
          donorLabel: `Bağışçı ${shortAddress(input.walletAddress)}`,
          amountSol: input.amountSol,
          nowMs: Date.now(),
          txSignature: input.txSignature,
        });
        return {
          state: {
            ...state,
            lots: [...state.lots, lot],
            focusDonorWallet: DEMO_FAVOR_LATEST_DONOR
              ? input.walletAddress
              : state.focusDonorWallet,
          },
        };
      });
      // Bağış zincirde zaten havuza girdi; lot toplamını bakiyeyle yeniden eşitle
      reconcilePool();
    },
    [reconcilePool],
  );

  const recordApprovedPayment = useCallback(
    (input: ApprovedPaymentInput): PaymentRecord | null => {
      const out: { payment: PaymentRecord | null } = { payment: null };

      mutateShared((state) => {
        const nowMs = Date.now();
        const createdAt = new Date(nowMs).toISOString();

        // Kategori sınırı yok: tutar ortak havuzdaki lotlardan yaşlandırma sırasıyla düşülür
        const allocation = allocateFromPool(
          state.lots,
          input.amountSol,
          nowMs,
          {
            priorityWallet: DEMO_FAVOR_LATEST_DONOR
              ? state.focusDonorWallet
              : null,
          },
        );

        // Ödeme zincirde zaten yapıldı; lotlar geride kalmışsa fark ortak havuza yazılır
        const slices: AllocationSlice[] = [...allocation.slices];
        if (allocation.shortfallSol > 1e-9) {
          slices.push({
            lotId: "lot-vault-unallocated",
            donorWallet: POOL_VAULT_WALLET,
            donorLabel: "Ortak Havuz Bakiyesi",
            amountSol: allocation.shortfallSol,
            reason: "balance_priority",
            drainedCompletely: false,
          });
        }

        const payment: PaymentRecord = {
          id: newId("pay"),
          createdAt,
          supplierId: input.supplier.id,
          supplierName: input.supplier.businessName,
          supplierVkn: input.supplier.vkn,
          supplierWallet: input.supplier.walletAddress,
          supplierCity: input.supplier.city,
          supplierDistrict: input.supplier.district,
          category: input.supplier.sector,
          amountSol: input.amountSol,
          amountTry: Math.round(input.amountSol * SOL_TRY_RATE * 100) / 100,
          receiptMerchant: input.receiptMerchant,
          txSignature: input.txSignature,
          receiptHash: input.receiptHash,
          slices,
        };

        const notifications: DonorNotification[] = slices
          .filter((slice) => slice.donorWallet !== POOL_VAULT_WALLET)
          .map((slice) => ({
            id: newId("ntf"),
            createdAt,
            donorWallet: slice.donorWallet,
            amountSol: slice.amountSol,
            amountTry: Math.round(slice.amountSol * SOL_TRY_RATE * 100) / 100,
            supplierName: input.supplier.businessName,
            category: input.supplier.sector,
            receiptMerchant: input.receiptMerchant,
            txSignature: input.txSignature,
            receiptHash: input.receiptHash,
            allocationReason: slice.reason,
          }));

        out.payment = payment;

        return {
          state: {
            ...state,
            lots: allocation.lots,
            payments: [payment, ...state.payments].slice(0, 100),
            notifications: [...notifications, ...state.notifications].slice(
              0,
              300,
            ),
            stats: {
              ...state.stats,
              deliveries: state.stats.deliveries + 1,
              paidSol: state.stats.paidSol + input.amountSol,
            },
          },
          signal: {
            type: "PAYMENT_RECEIVED",
            paymentId: payment.id,
            supplierVkn: input.supplier.vkn,
            amountSol: input.amountSol,
          },
        };
      });

      return out.payment;
    },
    [],
  );

  const recordRejectedAudit = useCallback((blockedTry: number) => {
    mutateShared((state) => ({
      state: {
        ...state,
        stats: {
          ...state.stats,
          blocked: state.stats.blocked + 1,
          blockedTry: state.stats.blockedTry + Math.max(blockedTry, 0),
        },
      },
    }));
  }, []);

  /* --------------------------------- Değer --------------------------------- */

  const showPortal = session !== null && !showHome;
  const poolSpendableSol = vaultSol === null ? 0 : getSpendableSol(vaultSol);

  const value = useMemo<AppState>(
    () => ({
      session,
      showPortal,
      goHome,
      enterPortal,
      loginOpen,
      loginInitialRole,
      openLogin,
      closeLogin,
      login,
      logout,
      vaultSol,
      poolSpendableSol,
      vaultConfigured: VAULT_PUBKEY !== null,
      balanceError,
      refreshVaultBalance,
      supplierBalances,
      refreshSupplierBalances,
      lots: shared.lots,
      suppliers: shared.suppliers,
      notifications: shared.notifications,
      payments: shared.payments,
      stats: shared.stats,
      registerSupplier,
      addLiveDonation,
      recordApprovedPayment,
      recordRejectedAudit,
      beginPaymentFlow,
      endPaymentFlow,
    }),
    [
      session,
      showPortal,
      goHome,
      enterPortal,
      loginOpen,
      loginInitialRole,
      openLogin,
      closeLogin,
      login,
      logout,
      vaultSol,
      poolSpendableSol,
      balanceError,
      refreshVaultBalance,
      supplierBalances,
      refreshSupplierBalances,
      shared,
      registerSupplier,
      addLiveDonation,
      recordApprovedPayment,
      recordRejectedAudit,
      beginPaymentFlow,
      endPaymentFlow,
    ],
  );

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}