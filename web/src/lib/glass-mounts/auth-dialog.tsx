"use client";

import type { ComponentProps } from "react";

import { AuthDialog } from "@/components/chat/auth-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function AuthDialogMount(props: ComponentProps<typeof AuthDialog>) {
  return <GlassSeam surface="auth-dialog" Current={AuthDialog} props={props} />;
}
