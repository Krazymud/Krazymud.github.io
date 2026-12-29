// Shared URL data only. No application imports, account state or storage.
export const tableOrigin = 'https://mj.erinamae.site'

export function roomLink(code: string, origin = tableOrigin) {
  // The standalone development server mounts its table at /mahjong.
  const url = new URL(origin === tableOrigin ? '/' : '/mahjong', origin)
  if (/^[0-9]{6}$/.test(code)) url.searchParams.set('room', code)
  return url.href
}
