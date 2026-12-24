import { accessSync, constants, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createService } from './service.mjs'
import { diskStore } from './table.mjs'
import { runtime } from './runtime.mjs'

const env = process.env
const mounts = env.MAHJONG_RUNTIME === 'cloudbase' ? readFileSync('/proc/self/mountinfo', 'utf8') : ''
const { host, port, origins, file, dataKey, ticketKey } = runtime(env, mounts)
accessSync(dirname(file), constants.R_OK | constants.W_OK | constants.X_OK)
const service = createService({origins, ticketKey, store:diskStore(file, dataKey)})
service.server.listen(port,host,()=>console.log('Mahjong ready on port',port))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>void service.close())
