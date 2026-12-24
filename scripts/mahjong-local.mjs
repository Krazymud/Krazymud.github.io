// HTTP byte ranges for the isolated two-device browser check.
export function parseByteRange(rangeHeader, total) {
  if (typeof rangeHeader !== 'string' || !Number.isInteger(total) || total <= 0) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!match || (!match[1] && !match[2])) return null
  let start, end
  if (!match[1]) {
    const suffix = Number(match[2])
    if (!Number.isInteger(suffix) || suffix <= 0) return null
    start = Math.max(0, total - suffix)
    end = total - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= total || start > end) {
    return null
  }
  return { start, end }
}

export function serveAudio(req, res, data) {
  const total = data.length
  const baseHeaders = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  const range = req.headers.range
  if (!range) {
    res.writeHead(200, { ...baseHeaders, 'Content-Length': total })
    res.end(req.method === 'HEAD' ? undefined : data)
    return 200
  }
  const parsed = parseByteRange(range, total)
  if (!parsed) {
    res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` })
    res.end()
    return 416
  }
  const chunk = data.subarray(parsed.start, parsed.end + 1)
  res.writeHead(206, {
    ...baseHeaders,
    'Content-Range': `bytes ${parsed.start}-${parsed.end}/${total}`,
    'Content-Length': chunk.length,
  })
  res.end(req.method === 'HEAD' ? undefined : chunk)
  return 206
}
