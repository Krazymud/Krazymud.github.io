import { isAbsolute } from 'node:path'
import { createService } from './service.mjs'
import { diskStore } from './table.mjs'

const env = process.env
const port = Number(env.PORT ?? 8787)
const origins = (env.MAHJONG_ORIGINS ?? '').split(',').map(s=>s.trim()).filter(Boolean)
if (!origins.length || origins.some(s=>{
  const u=new URL(s)
  return u.origin !== s || (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1','localhost'].includes(u.hostname)))
})) throw Error('Specify MAHJONG_ORIGINS as exact HTTPS origins')
if (!isAbsolute(env.MAHJONG_FILE || '')) throw Error('Specify an absolute private MAHJONG_FILE')
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port')
if (env.MAHJONG_TICKET_KEY?.toLowerCase() === env.MAHJONG_DATA_KEY?.toLowerCase())
  throw Error('Use separate random keys for login and saved games')
const service = createService({origins, ticketKey:env.MAHJONG_TICKET_KEY,
  store:diskStore(env.MAHJONG_FILE, env.MAHJONG_DATA_KEY)})
service.server.listen(port,'127.0.0.1',()=>console.log('Mahjong ready on loopback port',port))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>void service.close())
