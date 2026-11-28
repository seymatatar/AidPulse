// components/WalletButton.tsx
"use client";

import dynamic from "next/dynamic";

// SSR hydration hatasını önlemek için yalnızca istemcide yüklenir
const WalletMultiButton = dynamic(
  async () =>
    (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  {
    ssr: false,
    loading: () => <div className="h-10 w-36 rounded-lg bg-zinc-800" />,
  },
);

export default function WalletButton() {
  return (
    <WalletMultiButton style={{ height: 40, fontSize: 14, borderRadius: 8 }} />
  );
}