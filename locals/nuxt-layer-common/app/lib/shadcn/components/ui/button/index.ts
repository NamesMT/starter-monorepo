import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[background-color,color,box-shadow,filter,translate] duration-150 kit-focus disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground elevate-part hover:brightness-110 active:translate-y-px active:elevate-pressed',
        destructive:
          'bg-destructive text-destructive-foreground elevate-part hover:brightness-110 active:translate-y-px active:elevate-pressed',
        outline:
          'border border-input bg-card text-card-foreground elevate-plate hover:bg-accent hover:text-accent-foreground active:translate-y-px active:elevate-pressed',
        secondary:
          'bg-secondary text-secondary-foreground elevate-part hover:brightness-105 active:translate-y-px active:elevate-pressed',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 px-3',
        lg: 'h-12 rounded-lg px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
