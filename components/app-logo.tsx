"use client";

import Image from "next/image";
import { useState } from "react";

/** The app's own logo, or its first letter if the logo can't load. Same space either way. */
export function AppLogo({ src, name, large = false }: { src: string; name: string; large?: boolean }) {
  const [failed, setFailed] = useState(!src.startsWith("https://"));
  const size = large ? 40 : 24;
  const box = large ? "size-10" : "size-6";
  return failed ? (
    <span aria-hidden className={`${box} flex shrink-0 items-center justify-center rounded-md bg-muted font-bold`}>{name.charAt(0)}</span>
  ) : (
    <Image src={src} alt="" width={size} height={size} unoptimized className={`${box} shrink-0 object-contain`} onError={() => setFailed(true)} />
  );
}
