// components/SolanaProvider.tsx
"use client";

import type { ReactNode } from "react";
import type { Adapter } from "@solana/wallet-adapter-base";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_ENDPOINT } from "@/lib/constants";

// Phantom, Wallet Standard ile otomatik algılanır; ekstra adaptör gerekmez.
const WALLETS: Adapter[] = [];

export default function SolanaProvider({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <ConnectionProvider endpoint={RPC_ENDPOINT}>
      <WalletProvider wallets={WALLETS} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}