// app/page.tsx
"use client";

import { useAppState } from "@/components/AppStateProvider";
import HomeView from "@/components/views/HomeView";
import DonorView from "@/components/views/DonorView";
import SupplierView from "@/components/views/SupplierView";
import VolunteerView from "@/components/views/VolunteerView";

export default function HomePage() {
  const { session, showPortal } = useAppState();

  // Giriş yapılmadıysa (veya Ana Sayfa seçildiyse) herkese açık vitrin
  if (!session || !showPortal) {
    return <HomeView />;
  }

  switch (session.role) {
    case "donor":
      return <DonorView />;
    case "volunteer":
      return <VolunteerView />;
    case "supplier":
      return <SupplierView />;
    default:
      return <HomeView />;
  }
}