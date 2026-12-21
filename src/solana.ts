import {Connection,PublicKey,Transaction,TransactionInstruction} from '@solana/web3.js'
import {Buffer} from 'buffer'
const memoId=new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const rpc=()=>new Connection('https://api.mainnet-beta.solana.com',{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'})})
export function buildMemo(memo:string,signer:string,blockhash:string){
 if(!memo.startsWith('GRIM/v1|')||Buffer.byteLength(memo)>480)throw Error('Invalid receipt')
 const key=new PublicKey(signer)
 return new Transaction({recentBlockhash:blockhash,feePayer:key}).add(new TransactionInstruction({
  programId:memoId,keys:[{pubkey:key,isSigner:true,isWritable:false}],data:Buffer.from(memo,'utf8')
 }))
}
type Wallet={isPhantom:boolean;connect():Promise<{publicKey:PublicKey}>;signAndSendTransaction(tx:Transaction):Promise<{signature:string}>}
export type Receipt={signature:string;signer:string;memo:string}
export async function sign(memo:string,requiredSigner?:string){
 const wallet=(window as Window&{phantom?:{solana?:Wallet}}).phantom?.solana
 if(!wallet?.isPhantom)throw Error('phantom')
 const signer=(await wallet.connect()).publicKey.toBase58()
 if(requiredSigner&&signer!==requiredSigner)throw Error("signer")
 const connection=rpc()
 if(await connection.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')throw Error('network')
 const {blockhash}=await connection.getLatestBlockhash('confirmed')
 const {signature}=await wallet.signAndSendTransaction(buildMemo(memo,signer,blockhash))
 if(!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature))throw Error('response')
 return {signer,memo,signature}
}
export function matches(tx:any,receipt:Receipt){
 const msg=tx?.transaction?.message,ix=msg?.instructions?.[0]
 return tx?.meta?.err===null&&tx.transaction.signatures[0]===receipt.signature&&msg.accountKeys[0]?.signer&&
 msg.accountKeys[0].pubkey.toBase58()===receipt.signer&&msg.instructions.length===1&&ix?.programId.toBase58()===memoId.toBase58()&&ix.parsed===receipt.memo
}
export async function verify(receipt:Receipt){
 const tx=await rpc().getParsedTransaction(receipt.signature,{commitment:'finalized',maxSupportedTransactionVersion:0})
 if(!tx)return null
 return matches(tx,receipt)?tx.slot:-1
}
export async function readMemo(signature:string){
 if(!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature))throw Error('Invalid signature')
 const tx=await rpc().getParsedTransaction(signature,{commitment:'finalized',maxSupportedTransactionVersion:0})
 if(!tx)throw Error('Pending or unavailable')
 const ix=tx.transaction.message.instructions[0]
 const memo='parsed' in ix?ix.parsed:null
 const signer=tx.transaction.message.accountKeys[0].pubkey.toBase58()
 if(typeof memo!=='string'||!matches(tx,{signature,signer,memo}))throw Error('Invalid receipt')
 return {signature,signer,memo,slot:tx.slot}
}
