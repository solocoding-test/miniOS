"use client";

import dynamic from "next/dynamic";

const Desktop = dynamic(() => import("@/components/desktop/Desktop"), {
  ssr: false,
});

export default function Home() {
  return (
    <div className="w-screen h-screen overflow-hidden">
      <Desktop />
    </div>
  );
}
