"use client";
import type { ReactNode } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ className = "link", children = "Abmelden" }: { className?: string; children?: ReactNode }) {
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await authClient.signOut();
        window.location.href = "/anmelden";
      }}
    >
      {children}
    </button>
  );
}
