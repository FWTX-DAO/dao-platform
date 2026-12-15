"use client";

import { type ReactNode } from "react";
import Navbar from "@components/navbar";
import Sidebar from "@components/Sidebar";
import { useSidebar } from "@shared/contexts/SidebarContext";

export function PlatformShell({
  children,
  ...access
}: {
  children: ReactNode;
  memberArea: boolean;
  paidMember: boolean;
  admin: boolean;
  reviewLearning: boolean;
}) {
  const { isOpen } = useSidebar();

  return (
    <div data-app-shell className="min-h-screen bg-dao-cream">
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:z-50 focus-visible:top-4 focus-visible:left-4 focus-visible:px-4 focus-visible:py-2 focus-visible:bg-white focus-visible:text-gray-900 focus-visible:rounded-md focus-visible:shadow-lg focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        Skip to main content
      </a>
      <Navbar />
      {/* Reserves the pinned navbar's height (h-16 plus its 1px border). */}
      <div aria-hidden className="h-[65px]" />
      <Sidebar {...access} />
      {/* The document is dark by default; member pages are light. */}
      <main
        id="main-content"
        className={`text-foreground scheme-light pt-5 sm:pt-6 pb-8 min-w-0 transition-[margin] duration-300 ease-in-out ${
          isOpen ? "md:ml-64" : "md:ml-0"
        }`}
      >
        <div className="w-full px-4 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
