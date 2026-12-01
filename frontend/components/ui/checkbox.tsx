"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-emerald-600/40 dark:border-emerald-400/40 bg-white/70 dark:bg-white/10 backdrop-blur-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all duration-250 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90 outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-emerald-600 focus-visible:ring-3 focus-visible:ring-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-emerald-600 data-checked:bg-emerald-600 data-checked:text-white data-checked:shadow-[0_2px_10px_rgba(16,185,129,0.35)]",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
