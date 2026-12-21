import * as Primitive from '@radix-ui/react-accordion'
import {Plus} from 'lucide-react'
export const Accordion=Primitive.Root
export function AccordionItem({title,children}:{title:string;children:React.ReactNode}){
return <Primitive.Item value={title} className="question" data-slot="accordion-item"><Primitive.Header><Primitive.Trigger>{title}<Plus/></Primitive.Trigger></Primitive.Header><Primitive.Content className="answer"><p>{children}</p></Primitive.Content></Primitive.Item>
}
