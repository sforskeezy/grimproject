import * as React from 'react'
import {Slot} from '@radix-ui/react-slot'
import {cva,type VariantProps} from 'class-variance-authority'
import {clsx} from 'clsx'
import {twMerge} from 'tailwind-merge'
const buttonVariants=cva("btn",{
  variants:{variant:{default:"btn-primary",outline:"btn-outline",secondary:"btn-light",ghost:"btn-ghost"},size:{default:"btn-md",sm:"btn-sm",icon:"btn-icon"}},
  defaultVariants:{variant:"default",size:"default"}
})
export function Button({className,variant,size,asChild=false,...props}:React.ComponentProps<"button">&VariantProps<typeof buttonVariants>&{asChild?:boolean}){
  const Comp=asChild?Slot:"button"
  return <Comp data-slot="button" className={twMerge(clsx(buttonVariants({variant,size}),className))} {...props}/>
}
