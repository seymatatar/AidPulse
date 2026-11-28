// components/LoginModal.tsx
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowLeft, BadgeCheck, Heart, Store, X, Zap } from "lucide-react";
import WalletButton from "@/components/WalletButton";
import { useAppState } from "@/components/AppStateProvider";
import {
  CATEGORY_META,
  DEMO_STK_CODE,
  DEMO_SUPPLIER_NAME,
  DEMO_SUPPLIER_VKN,
  SUPPLIER_SECTORS,
  lookupStk,
} from "@/lib/constants";
import { shortAddress } from "@/lib/format";
import type { PoolCategory, UserRole } from "@/types";

type IconType = React.ComponentType<{ className?: string }>;

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  description: string;
  icon: IconType;
  accent: string;
}> = [
  {
    role: "donor",
    title: "Bağışçı Girişi",
    description:
      "Phantom cüzdanını bağla, tek havuza bağış yap ve bağışının nerede kullanıldığını izle.",
    icon: Heart,
    accent: "text-rose-400 bg-rose-500/10 ring-rose-500/30",
  },
  {
    role: "volunteer",
    title: "Saha Gönüllüsü (Yardımsever)",
    description:
      "STK davet koduyla giriş yap, kasada fiş denetle ve sahada teslimatı kanıtla.",
    icon: BadgeCheck,
    accent: "text-emerald-400 bg-emerald-500/10 ring-emerald-500/30",
  },
  {
    role: "supplier",
    title: "Tedarikçi Girişi",
    description: "10 haneli VKN ile işletme panelinize girin veya 15 sn'de kayıt olun.",
    icon: Store,
    accent: "text-amber-400 bg-amber-500/10 ring-amber-500/30",
  },
];

const inputClass =
  "mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 outline-hidden placeholder:text-zinc-600 focus:border-emerald-500";

/* -------------------------------------------------------------------------- */
/*  Bağışçı girişi                                                            */
/* -------------------------------------------------------------------------- */

function DonorLogin() {
  const { login } = useAppState();
  const { publicKey } = useWallet();
  const address = publicKey ? publicKey.toBase58() : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        Phantom cüzdanınızı bağlayın. Ardından Bağışçı Portalı&apos;na girip
        Devnet SOL bağışlayabilirsiniz.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <WalletButton />
        {address && (
          <span className="font-mono text-xs text-emerald-300">
            Bağlı: {shortAddress(address, 6)}
          </span>
        )}
      </div>
      <button
        type="button"
        disabled={!address}
        onClick={() => {
          if (!address) return;
          login({
            role: "donor",
            displayName: shortAddress(address),
            walletAddress: address,
          });
        }}
        className="w-full rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Bağışçı Portalına Gir
      </button>
      {!address && (
        <p className="text-xs text-zinc-500">
          Devam etmek için önce cüzdanınızı bağlayın.
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Saha gönüllüsü girişi (STK davet kodu)                                    */
/* -------------------------------------------------------------------------- */

function VolunteerLogin() {
  const { login } = useAppState();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const stk = lookupStk(code);
    if (!stk) {
      setError("Geçersiz STK davet kodu. Lütfen kurumunuzun verdiği kodu girin.");
      return;
    }
    login({
      role: "volunteer",
      displayName: stk.name,
      stkCode: stk.code,
      stkName: stk.name,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="stk-code" className="text-sm font-medium">
          STK Davet Kodu
        </label>
        <input
          id="stk-code"
          type="text"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          placeholder="Örn. AFAD-HTY-2026"
          autoComplete="off"
          className={`${inputClass} font-mono uppercase`}
        />
        <button
          type="button"
          onClick={() => {
            setCode(DEMO_STK_CODE);
            setError(null);
          }}
          className="mt-2 text-xs font-medium text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
        >
          Demo Kodu Doldur
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
      >
        Saha Gönüllüsü Olarak Gir
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*  Tedarikçi girişi / yeni işletme kaydı                                     */
/* -------------------------------------------------------------------------- */

function SupplierLogin() {
  const { login, suppliers, registerSupplier } = useAppState();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(null);

  // Giriş
  const [vkn, setVkn] = useState("");

  // Kayıt
  const [businessName, setBusinessName] = useState("");
  const [regVkn, setRegVkn] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [sector, setSector] = useState<PoolCategory>("water_food");

  function loginWithVkn(value: string) {
    if (!/^\d{10}$/.test(value)) {
      setError("VKN tam olarak 10 haneli bir sayı olmalıdır.");
      return;
    }
    const supplier = suppliers.find((item) => item.vkn === value);
    if (!supplier) {
      setError("Bu VKN ile kayıtlı işletme bulunamadı. Yeni işletme kaydı oluşturabilirsiniz.");
      return;
    }
    login({
      role: "supplier",
      displayName: supplier.businessName,
      supplierVkn: supplier.vkn,
      walletAddress: supplier.walletAddress,
    });
  }

  function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    loginWithVkn(vkn);
  }

  function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = businessName.trim();
    if (name.length < 2) {
      setError("Lütfen işletme adını girin.");
      return;
    }
    if (!/^\d{10}$/.test(regVkn)) {
      setError("VKN tam olarak 10 haneli bir sayı olmalıdır.");
      return;
    }
    if (city.trim().length < 2 || district.trim().length < 2) {
      setError("Lütfen şehir ve ilçe bilgisini girin.");
      return;
    }
    const result = registerSupplier({
      businessName: name,
      vkn: regVkn,
      city: city.trim(),
      district: district.trim(),
      sector,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    login({
      role: "supplier",
      displayName: result.supplier.businessName,
      supplierVkn: result.supplier.vkn,
      walletAddress: result.supplier.walletAddress,
    });
  }

  const switchTab = (next: "login" | "register") => {
    setTab(next);
    setError(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
        {(
          [
            ["login", "VKN ile Giriş"],
            ["register", "Yeni İşletme Kaydı"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => switchTab(id)}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === id
                ? "bg-emerald-500/15 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "login" ? (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-vkn" className="text-sm font-medium">
              İşletme VKN (10 haneli)
            </label>
            <input
              id="login-vkn"
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={vkn}
              onChange={(event) => {
                setVkn(event.target.value.replace(/\D/g, "").slice(0, 10));
                setError(null);
              }}
              placeholder="1234567890"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
          >
            İşletme Paneline Gir
          </button>

          <button
            type="button"
            onClick={() => loginWithVkn(DEMO_SUPPLIER_VKN)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-medium transition-colors hover:border-emerald-500/60"
          >
            Demo İşletmesiyle Gir ·{" "}
            <span className="text-zinc-400">
              {DEMO_SUPPLIER_NAME} ({DEMO_SUPPLIER_VKN})
            </span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleRegister} className="space-y-3">
          <div>
            <label htmlFor="reg-name" className="text-sm font-medium">
              İşletme Adı
            </label>
            <input
              id="reg-name"
              type="text"
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
              placeholder="Örn. Çınar Market"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="reg-vkn" className="text-sm font-medium">
              VKN (10 haneli)
            </label>
            <input
              id="reg-vkn"
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={regVkn}
              onChange={(event) =>
                setRegVkn(event.target.value.replace(/\D/g, "").slice(0, 10))
              }
              placeholder="1234567890"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-city" className="text-sm font-medium">
                Şehir
              </label>
              <input
                id="reg-city"
                type="text"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Hatay"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="reg-district" className="text-sm font-medium">
                İlçe
              </label>
              <input
                id="reg-district"
                type="text"
                value={district}
                onChange={(event) => setDistrict(event.target.value)}
                placeholder="Defne"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label htmlFor="reg-sector" className="text-sm font-medium">
              Sektör
            </label>
            <select
              id="reg-sector"
              value={sector}
              onChange={(event) => setSector(event.target.value as PoolCategory)}
              className={inputClass}
            >
              {SUPPLIER_SECTORS.map((id) => (
                <option key={id} value={id}>
                  {CATEGORY_META[id].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
          >
            <Zap className="h-4 w-4" />
            15 Saniyede Kayıt Ol & Cüzdan Oluştur
          </button>
          <p className="text-xs text-zinc-500">
            Demo: Solana Devnet cüzdanı otomatik oluşturulur, gizli anahtar
            saklanmaz.
          </p>
        </form>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Modal                                                                     */
/* -------------------------------------------------------------------------- */

function LoginDialog() {
  const { closeLogin, loginInitialRole } = useAppState();
  const [mode, setMode] = useState<UserRole | null>(loginInitialRole);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLogin();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeLogin]);

  const activeCard = ROLE_CARDS.find((card) => card.role === mode) ?? null;

  return (
    <div
      className="fixed inset-0 z-100 flex items-start justify-center overflow-y-auto bg-zinc-950/80 p-4 backdrop-blur-sm sm:items-center"
      onClick={closeLogin}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Giriş yap"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            {activeCard ? (
              <button
                type="button"
                onClick={() => setMode(null)}
                className="mb-2 flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-100"
              >
                <ArrowLeft className="h-4 w-4" />
                Rol seçimine dön
              </button>
            ) : null}
            <h2 className="text-xl font-bold">
              {activeCard ? activeCard.title : "AidPulse AI'a Giriş"}
            </h2>
            {!activeCard && (
              <p className="mt-1 text-sm text-zinc-400">
                Rolünüzü seçin. Ana sayfadaki şeffaflık vitrini herkese açıktır.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={closeLogin}
            aria-label="Kapat"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6">
          {!activeCard ? (
            <div className="grid gap-4 md:grid-cols-3">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => setMode(card.role)}
                    className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-950/60 p-5 text-left transition-colors hover:border-emerald-500/50"
                  >
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-lg ring-1 ${card.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 font-semibold">{card.title}</h3>
                    <p className="mt-1 text-sm text-zinc-400">
                      {card.description}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mx-auto max-w-md">
              {activeCard.role === "donor" && <DonorLogin />}
              {activeCard.role === "volunteer" && <VolunteerLogin />}
              {activeCard.role === "supplier" && <SupplierLogin />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginModal() {
  const { loginOpen } = useAppState();
  // Kapanınca içerik tamamen kaldırılır; açılışta form durumları sıfırlanır
  return loginOpen ? <LoginDialog /> : null;
}