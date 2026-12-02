"use client";

import { useState, type ReactNode } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/** A button that opens its children in a dialog. Children may be rendered on the server. */
export function ModalButton({
  label,
  title,
  description,
  children,
  size = "md",
  variant = "secondary",
}: {
  label: ReactNode;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  size?: "md" | "lg";
  variant?: ButtonVariant;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} className="h-10" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} description={description} size={size}>
        {children}
      </Sheet>
    </>
  );
}
