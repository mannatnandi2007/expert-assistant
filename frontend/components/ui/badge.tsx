import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all duration-250 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-[1.04] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-emerald-600/85 text-white border-emerald-400/30 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] [a]:hover:bg-emerald-600",
        secondary:
          "bg-white/70 dark:bg-white/10 text-emerald-900 dark:text-emerald-100 border-emerald-500/20 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] [a]:hover:bg-white/90",
        destructive:
          "bg-destructive/12 text-destructive border-destructive/20 backdrop-blur-md",
        outline:
          "border-emerald-500/25 bg-white/45 dark:bg-white/8 text-emerald-950 dark:text-emerald-100 backdrop-blur-sm [a]:hover:bg-white/75",
        ghost:
          "hover:bg-emerald-500/10 hover:text-emerald-950",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
