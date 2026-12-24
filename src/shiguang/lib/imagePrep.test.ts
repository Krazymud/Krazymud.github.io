import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectPhotoMeta, parseExifDateToIso, parseFilenameDateToIso } from './imagePrep'

const { parseMock, gpsMock } = vi.hoisted(() => ({
  parseMock: vi.fn(async (): Promise<Record<string, unknown> | undefined> => undefined),
  gpsMock: vi.fn(async (): Promise<{ latitude?: number; longitude?: number } | undefined> => undefined),
}))

vi.mock('exifr', () => ({
  default: { parse: parseMock, gps: gpsMock },
  parse: parseMock,
  gps: gpsMock,
}))

describe('imagePrep date extraction', () => {
  afterEach(() => {
    parseMock.mockReset()
    parseMock.mockResolvedValue(undefined)
    gpsMock.mockReset()
    gpsMock.mockResolvedValue(undefined)
  })

  it('parses EXIF Date objects and EXIF colon strings', () => {
    expect(parseExifDateToIso(new Date(2024, 4, 20, 14, 30))).toBe('2024-05-20')
    expect(parseExifDateToIso('2025:12:03 08:15:22')).toBe('2025-12-03')
    expect(parseExifDateToIso('2025:02:30 10:00:00')).toBeNull()
    expect(parseExifDateToIso(undefined)).toBeNull()
  })

  it('extracts valid dates from camera filenames', () => {
    expect(parseFilenameDateToIso('IMG_20250412_183011.jpg')).toBe('2025-04-12')
    expect(parseFilenameDateToIso('2024-09-01-sunset.webp')).toBe('2024-09-01')
    expect(parseFilenameDateToIso('PXL_20231105_09123344.jpg')).toBe('2023-11-05')
    expect(parseFilenameDateToIso('random-photo.jpg')).toBeNull()
    expect(parseFilenameDateToIso('IMG_20240230.jpg')).toBeNull()
  })

  it('prefers EXIF DateTimeOriginal, falling back to filename then file.lastModified', async () => {
    parseMock.mockResolvedValueOnce({ DateTimeOriginal: new Date(2023, 7, 19, 10, 0) })
    const withExif = new File(['x'], 'IMG_20250101_000000.jpg', {
      type: 'image/jpeg',
      lastModified: new Date(2026, 0, 2).getTime(),
    })
    await expect(detectPhotoMeta(withExif)).resolves.toMatchObject({ date: '2023-08-19', dateSource: 'exif' })

    parseMock.mockResolvedValueOnce(undefined)
    const withFilename = new File(['x'], 'IMG_20250412_120000.jpg', {
      type: 'image/jpeg',
      lastModified: new Date(2026, 0, 2).getTime(),
    })
    await expect(detectPhotoMeta(withFilename)).resolves.toMatchObject({ date: '2025-04-12', dateSource: 'filename' })

    parseMock.mockRejectedValueOnce(new Error('bad header'))
    const withMtime = new File(['x'], 'holiday.png', {
      type: 'image/png',
      lastModified: new Date(2024, 9, 6, 12, 0).getTime(),
    })
    await expect(detectPhotoMeta(withMtime)).resolves.toMatchObject({ date: '2024-10-06', dateSource: 'file' })
  })

  it('extracts both EXIF date and offline GPS city via detectPhotoMeta', async () => {
    parseMock.mockResolvedValueOnce({ DateTimeOriginal: new Date(2025, 4, 20, 18, 0) })
    gpsMock.mockResolvedValueOnce({ latitude: 22.5431, longitude: 114.0579 })
    const file = new File(['x'], 'trip.jpg', { type: 'image/jpeg' })
    await expect(detectPhotoMeta(file)).resolves.toEqual({
      date: '2025-05-20',
      dateSource: 'exif',
      location: '深圳',
      locationSource: 'gps',
    })

    parseMock.mockResolvedValueOnce(undefined)
    gpsMock.mockResolvedValueOnce(undefined)
    const noGps = new File(['x'], '2024-11-12-walk.jpg', { type: 'image/jpeg' })
    await expect(detectPhotoMeta(noGps)).resolves.toEqual({
      date: '2024-11-12',
      dateSource: 'filename',
      location: '',
      locationSource: 'none',
    })
  })
})
