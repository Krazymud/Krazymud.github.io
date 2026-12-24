import { isAbsolute } from 'node:path'
import { keyBytes } from './table.mjs'

// Only the managed container listens outside loopback. Fail closed when
// persistent storage was omitted, rather than dealing into a temporary layer.
export function runtime(env, mounts = '') {
  const managed = env.MAHJONG_RUNTIME === 'cloudbase'
  if (env.MAHJONG_RUNTIME && !managed) throw Error('Unknown MAHJONG_RUNTIME')
  const origins = (env.MAHJONG_ORIGINS ?? '').split(',').map(s=>s.trim()).filter(Boolean)
  if (!origins.length || origins.some(s=>{
    const u = new URL(s)
    const loopback = !managed && u.protocol === 'http:' && ['127.0.0.1','localhost'].includes(u.hostname)
    return u.origin !== s || (u.protocol !== 'https:' && !loopback)
  })) throw Error('Specify MAHJONG_ORIGINS as exact HTTPS origins')
  const port = Number(env.PORT ?? (managed ? 8080 : 8787))
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port')
  const dataKey = env.MAHJONG_DATA_KEY, ticketKey = env.MAHJONG_TICKET_KEY
  if (keyBytes(dataKey).equals(keyBytes(ticketKey))) throw Error('Use separate keys for login and saved games')
  if (managed && !mounts.split('\n').some(line => {
    const fields = line.split(' ')
    return fields[4] === '/data' && fields[5]?.split(',').includes('rw')
      && /^nfs4? /.test(line.split(' - ')[1] ?? '')
  })) throw Error('Mount a writable private CFS share at /data before starting the table')
  const file = managed ? '/data/mahjong.bin' : env.MAHJONG_FILE
  if (!isAbsolute(file || '')) throw Error('Specify an absolute private MAHJONG_FILE')
  return { host: managed ? '0.0.0.0' : '127.0.0.1', port, origins, file, ticketKey, dataKey }
}
