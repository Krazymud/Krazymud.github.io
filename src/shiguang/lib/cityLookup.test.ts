import { describe, expect, it } from 'vitest'
import { getCityCoords, lookupCityByCoords } from './cityLookup'

describe('lookupCityByCoords', () => {
  it('resolves Chinese cities from nearby coordinates', () => {
    expect(lookupCityByCoords(22.543, 114.06)).toBe('深圳')
    expect(lookupCityByCoords(39.91, 116.4)).toBe('北京')
    expect(lookupCityByCoords(30.25, 120.16)).toBe('杭州')
    expect(lookupCityByCoords(25.69, 100.16)).toBe('大理')
    expect(lookupCityByCoords(22.28, 114.16)).toBe('香港')
    expect(lookupCityByCoords(25.04, 121.55)).toBe('台北')
  })

  it('resolves popular international destinations', () => {
    expect(lookupCityByCoords(35.68, 139.69)).toBe('东京')
    expect(lookupCityByCoords(64.15, -21.94)).toBe('雷克雅未克')
    expect(lookupCityByCoords(48.86, 2.35)).toBe('巴黎')
  })

  it('returns null for Null Island, invalid coordinates, or open ocean', () => {
    expect(lookupCityByCoords(0, 0)).toBeNull()
    expect(lookupCityByCoords(Number.NaN, 114)).toBeNull()
    expect(lookupCityByCoords(95, 114)).toBeNull()
    expect(lookupCityByCoords(0, -140)).toBeNull()
  })

  it('resolves coordinates back from city names for footprint plotting', () => {
    expect(getCityCoords('深圳')).toEqual({ lat: 22.5431, lon: 114.0579 })
    expect(getCityCoords('大理 · 洱海')).toEqual({ lat: 25.6065, lon: 100.2676 })
    expect(getCityCoords('未知秘境')).toBeNull()
  })
})
