import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FieldProps {
  label: string;
  children: ReactNode;
  isRequired?: boolean;
  className?: string;
  as?: "label" | "div";
}

export default function Field({
  label,
  children,
  isRequired,
  className,
  as: Component = "label",
}: FieldProps) {
  return (
    <Component className={cn("grid min-w-0 gap-1 text-sm font-medium", className)}>
      <span>
        {label}
        {isRequired && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
    </Component>
  );
}

