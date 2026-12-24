import { signedCosRequest, type CosCreds } from './cosAuth'
import { COS_VAULT_CONFIG } from './cosConfig'
import { encryptJson, decryptJson, type VaultKey } from './crypto'

// Games never write the main manifest, albums or backup blobs. This singleton
// for the pair uses the same encrypted, non-backed-up live/ area as presence.
export interface TableChannel {
  realtime?: {url:string; ticket:(device:string)=>Promise<string>; localDemo?:boolean}
  read(previousTag?: string | null): Promise<{ data: unknown; tag: string | null }>
  write(data: unknown, tag: string | null): Promise<string>
  loadLocal(): Promise<unknown>
  saveLocal(data: unknown): Promise<void>
}

const localKey='shiguang.mahjong.local.v1'
const path='/live/mahjong-v1.json'

export async function fetchTableTicket(api:typeof fetch, issuer:string, gate:string, device:string) {
  if (!issuer || new URL(issuer).protocol !== 'https:' || !gate) throw Error('牌桌未授权')
  const response=await api(issuer,{
    method:'POST', headers:{'content-type':'application/json'}, redirect:'error',
    credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000),
    body:JSON.stringify({action:'mahjong',gate,device}),
  })
  if(!response.ok)throw Error('牌桌授权不可用')
  const {ticket}=await response.json()
  if(typeof ticket!=='string'||!/^\d{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(ticket))throw Error('牌桌授权未配置')
  return ticket
}

export function tableChannel(key:VaultKey, credentials:()=>Promise<CosCreds>, api:typeof fetch):TableChannel {
  async function request(body?:string, tag?:string|null) {
    const { bucket, region, vaultPrefix }=COS_VAULT_CONFIG
    if(!bucket||!region)throw Error('缺少联机配置')
    const method=body?'PUT':'GET'
    const headers:Record<string,string>={}
    if(body){
      headers['content-type']='application/octet-stream'
      if(tag)headers['if-match']=tag.startsWith('"')?tag:'"'+tag+'"'
      else headers['if-none-match']='*'
    }else if(tag)headers['if-none-match']=tag.startsWith('"')?tag:'"'+tag+'"'
    const signed=await signedCosRequest({bucket,region,key:vaultPrefix+path,method,body,headers,creds:await credentials()})
    return api(signed.url,{method,headers:signed.headers,body,cache:'no-store',redirect:'error',
      credentials:'omit',signal:AbortSignal.timeout(9000)})
  }
  function etag(r:Response){
    const tag=r.headers.get('etag')?.trim()
    if(!r.ok||!tag)throw Error('未能确认牌桌版本')
    return tag
  }
  let saves=Promise.resolve()
  return {
    async read(previousTag){
      const result=await request(undefined,previousTag)
      if(result.status===304&&previousTag)return {data:null,tag:previousTag}
      if(result.status===404)return {data:null,tag:null}
      const tag=etag(result)
      if(tag===previousTag)return {data:null,tag}
      return {data:await decryptJson(key,await result.text()),tag}
    },
    async write(data,tag){
      const r=await request(await encryptJson(key,data),tag)
      if(r.status===412)throw Error('牌桌已更新')
      return etag(r)
    },
    async loadLocal(){
      await saves.catch(()=>{})
      const sealed=localStorage.getItem(localKey)
      return sealed?decryptJson(key,sealed):null
    },
    saveLocal(data){
      saves=saves.catch(()=>{}).then(async()=>{
        localStorage.setItem(localKey,await encryptJson(key,data))
      })
      return saves
    },
  }
}
