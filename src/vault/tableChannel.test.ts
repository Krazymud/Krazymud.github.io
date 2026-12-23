import { expect, it, vi } from 'vitest'
import { generateDek } from './crypto'
import { tableChannel } from './tableChannel'

vi.mock('./cosConfig',()=>({COS_VAULT_CONFIG:{bucket:'fixture-111',region:'test',vaultPrefix:'vault'}}))
const auth=async()=>({secretId:'mock',secretKey:'test',sessionToken:'short'})
it('uses a separate encrypted live object and preconditions even on the first write',async()=>{
  const dek=await generateDek()
  const payload={private:'牌局测试',deck:[97,22,88]}
  const api=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:404}))
    .mockResolvedValueOnce(new Response('',{headers:{etag:'"v1"'}}))
  const c=tableChannel(dek,auth,api)
  expect(await c.read()).toEqual({tag:null,data:null})
  expect(await c.write(payload,null)).toBe('"v1"')
  const [path,init]=api.mock.calls[1]
  expect(path).toBe('https://fixture-111.cos.test.myqcloud.com/vault/live/mahjong-v1.json')
  expect(new Headers(init?.headers).get('if-none-match')).toBe('*')
  expect(init?.cache).toBe('no-store')
  expect(String(init?.body)).not.toMatch(/牌局测试|deck|private/)
  api.mockResolvedValueOnce(new Response(String(init?.body),{headers:{etag:'"v1"'}}))
    .mockResolvedValueOnce(new Response('',{status:412}))
  expect(await c.read()).toEqual({data:payload,tag:'"v1"'})
  await expect(c.write(payload,'v1')).rejects.toThrow()
  expect(new Headers(api.mock.calls[3][1]?.headers).get('if-match')).toBe('"v1"')
  api.mockResolvedValueOnce(new Response(null,{status:304}))
  expect(await c.read('"v1"')).toEqual({tag:'"v1"',data:null})
  expect(new Headers(api.mock.calls[4][1]?.headers).get('if-none-match')).toBe('"v1"')
})

it('serializes local saves under the vault key, separate from the live game',async()=>{
  const dek=await generateDek()
  const api=vi.fn<typeof fetch>()
  const channel=tableChannel(dek,auth,api)
  await Promise.all([channel.saveLocal({deck:[8]}),channel.saveLocal({deck:[9],private:'真实数据不会使用'})])
  expect(localStorage.getItem('shiguang.mahjong.local.v1')).not.toMatch(/deck|真实数据/)
  expect(await channel.loadLocal()).toMatchObject({deck:[9]})
  await expect(tableChannel(await generateDek(),auth,api).loadLocal()).rejects.toThrow()
  expect(api).not.toHaveBeenCalled()
  localStorage.removeItem('shiguang.mahjong.local.v1')
})
