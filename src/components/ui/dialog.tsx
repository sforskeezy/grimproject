import * as Primitive from '@radix-ui/react-dialog'
import {X} from 'lucide-react'
import {Button} from './button'
export const Dialog=Primitive.Root,DialogTrigger=Primitive.Trigger,DialogClose=Primitive.Close,DialogTitle=Primitive.Title,DialogDescription=Primitive.Description
export function DialogContent({children,...props}:React.ComponentProps<typeof Primitive.Content>){
 return <Primitive.Portal><Primitive.Overlay data-slot="dialog-overlay" className="overlay"/><Primitive.Content data-slot="dialog-content" className="modal" {...props}>{children}<Primitive.Close asChild><Button size="icon" variant="ghost" className="close" aria-label="Close"><X/></Button></Primitive.Close></Primitive.Content></Primitive.Portal>
}
