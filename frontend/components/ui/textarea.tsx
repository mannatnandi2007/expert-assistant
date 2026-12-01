import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "glass-input flex field-sizing-content min-h-20 w-full rounded-xl px-3 py-2.5 text-base text-foreground outline-none transition-transform duration-250 ease-[cubic-bezier(0.34,1.56,0.64,1)] focus-visible:scale-[1.005] placeholder:text-emerald-900/45 dark:placeholder:text-emerald-200/45 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
