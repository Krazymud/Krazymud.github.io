const { isIP } = require('node:net')
const { URL } = require('node:url')
const STS = require('qcloud-cos-sts')

/** @type {Map<string, { count: number; windowStart: number }>} */
const rateByIp = new Map()

const RATE_WINDOW_MS = 60_000
const RATE_MAX_PER_WINDOW = 30
let nextSweep = 0

function normalizeIp(value) {
  if (typeof value !== 'string') return 'unknown'
  const ip = value.trim()
  if (ip.includes('%')) return 'unknown' // Reject IPv6 zone identifiers.
  switch (isIP(ip)) {
    case 4: return ip
    case 6: return new URL(`http://[${ip}]/`).hostname.slice(1, -1)
    default: return 'unknown'
  }
}

function clientIp(event) {
  const ctx = event.requestContext || {}
  const source = ctx.sourceIp || ctx.identity?.sourceIp || ctx.http?.sourceIp || event.clientIp
  if (source) return normalizeIp(source)

  let address
  for (const [key, value] of Object.entries(event.headers || {})) {
    if (key.toLowerCase() !== 'x-scf-remote-addr') continue
    const ip = normalizeIp(value)
    if (address && address !== ip) return 'unknown'
    address = ip
  }
  return address || 'unknown'
}

function rateLimited(ip) {
  const now = Date.now()
  if (now >= nextSweep) {
    for (const [key, value] of rateByIp) {
      if (now - value.windowStart >= RATE_WINDOW_MS) rateByIp.delete(key)
    }
    nextSweep = now + RATE_WINDOW_MS
  }
  let entry = rateByIp.get(ip)
  if (!entry || now - entry.windowStart >= RATE_WINDOW_MS) {
    entry = { count: 0, windowStart: now }
    rateByIp.set(ip, entry)
  }
  entry.count += 1
  return entry.count > RATE_MAX_PER_WINDOW
}

function jsonResponse(statusCode, body, extraHeaders = {}) {
  const cors = process.env.CORS_ORIGIN || '*'
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': cors,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  }
}

exports.main_handler = async (event) => {
  const method =
    event.httpMethod || event.requestContext?.http?.method || event.method || 'POST'
  if (method === 'OPTIONS') {
    const cors = process.env.CORS_ORIGIN || '*'
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': cors,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
      body: '',
    }
  }

  if (method !== 'POST') return jsonResponse(405, { error: 'method' }, { Allow: 'POST, OPTIONS' })
  if (!['STS_GATE', 'COS_SECRET_ID', 'COS_SECRET_KEY', 'STS_RESOURCE'].every(key => process.env[key]?.trim())) {
    return jsonResponse(503, { error: 'configuration' })
  }
  if (rateLimited(clientIp(event))) return jsonResponse(429, { error: 'rate' })

  let body
  try {
    body =
      typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {}
  } catch {
    return jsonResponse(400, { error: 'body' })
  }

  if (typeof body?.gate !== 'string' || body.gate !== process.env.STS_GATE) {
    return jsonResponse(401, { error: 'gate' })
  }

  let credential
  try {
    credential = await new Promise((resolve, reject) => {
      STS.getCredential(
        {
          secretId: process.env.COS_SECRET_ID,
          secretKey: process.env.COS_SECRET_KEY,
          durationSeconds: 1800,
          policy: {
            version: '2.0',
            statement: [
              {
                action: [
                  'name/cos:GetObject',
                  'name/cos:PutObject',
                  'name/cos:HeadObject',
                ],
                effect: 'allow',
                resource: [process.env.STS_RESOURCE],
              },
            ],
          },
        },
        (err, data) => (err ? reject(err) : resolve(data)),
      )
    })
    if (!credential?.credentials?.tmpSecretId || !credential.credentials.tmpSecretKey ||
        !credential.credentials.sessionToken || !credential.expiredTime) throw new Error('Incomplete STS response')
  } catch {
    console.error('STS.getCredential failed')
    return jsonResponse(500, { error: 'sts' })
  }

  return jsonResponse(200, {
    secretId: credential.credentials.tmpSecretId,
    secretKey: credential.credentials.tmpSecretKey,
    sessionToken: credential.credentials.sessionToken,
    startTime: credential.startTime,
    expiredTime: credential.expiredTime,
  })
}
