"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/** Old links such as /settings#senders still land on their section (now /settings?s=senders). */
export function HashToSection({ ids }: { ids: string[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h && ids.includes(h) && sp.get("s") !== h) router.replace(`/settings?s=${h}`, { scroll: false });
  }, [ids, router, sp]);
  return null;
}
