export interface CityCoord {
  name: string
  lat: number
  lon: number
  /** Optional custom match radius in km (defaults to 85 km). */
  radiusKm?: number
}

// Pure-offline gazetteer of major Chinese cities, scenic destinations, SARs, and popular global travel spots.
// Keeps encrypted photo GPS coordinates strictly on-device with zero network requests.
const CITIES: CityCoord[] = [
  // 直辖市 & 港澳台
  { name: '北京', lat: 39.9042, lon: 116.4074, radiusKm: 100 },
  { name: '上海', lat: 31.2304, lon: 121.4737, radiusKm: 90 },
  { name: '天津', lat: 39.0842, lon: 117.2009 },
  { name: '重庆', lat: 29.563, lon: 106.5516, radiusKm: 110 },
  { name: '香港', lat: 22.3193, lon: 114.1694, radiusKm: 45 },
  { name: '澳门', lat: 22.1987, lon: 113.5439, radiusKm: 25 },
  { name: '台北', lat: 25.033, lon: 121.5654, radiusKm: 65 },
  { name: '台中', lat: 24.1477, lon: 120.6736 },
  { name: '台南', lat: 22.9997, lon: 120.227 },
  { name: '高雄', lat: 22.6273, lon: 120.3014 },
  { name: '花莲', lat: 23.9872, lon: 121.6016, radiusKm: 95 },
  { name: '垦丁', lat: 21.9465, lon: 120.7995, radiusKm: 65 },

  // 广东 / 大湾区
  { name: '广州', lat: 23.1291, lon: 113.2644, radiusKm: 75 },
  { name: '深圳', lat: 22.5431, lon: 114.0579, radiusKm: 60 },
  { name: '珠海', lat: 22.2707, lon: 113.5767, radiusKm: 55 },
  { name: '佛山', lat: 23.0215, lon: 113.1214, radiusKm: 60 },
  { name: '东莞', lat: 23.0207, lon: 113.7518, radiusKm: 55 },
  { name: '中山', lat: 22.5176, lon: 113.3928, radiusKm: 50 },
  { name: '惠州', lat: 23.1118, lon: 114.4162 },
  { name: '江门', lat: 22.5787, lon: 113.0819 },
  { name: '肇庆', lat: 23.0472, lon: 112.4651 },
  { name: '汕头', lat: 23.3541, lon: 116.682 },
  { name: '潮州', lat: 23.657, lon: 116.6226 },
  { name: '湛江', lat: 21.2707, lon: 110.3594 },
  { name: '清远', lat: 23.6818, lon: 113.056 },
  { name: '韶关', lat: 24.8104, lon: 113.5975 },

  // 浙江 / 江苏 / 安徽 / 福建 / 江西 / 山东
  { name: '杭州', lat: 30.2741, lon: 120.1551 },
  { name: '宁波', lat: 29.8683, lon: 121.544 },
  { name: '温州', lat: 27.9938, lon: 120.6994 },
  { name: '嘉兴', lat: 30.7468, lon: 120.7555 },
  { name: '湖州', lat: 30.8943, lon: 120.0868 },
  { name: '绍兴', lat: 30.0302, lon: 120.5802 },
  { name: '金华', lat: 29.0791, lon: 119.6474 },
  { name: '台州', lat: 28.6564, lon: 121.4208 },
  { name: '舟山', lat: 29.9853, lon: 122.2072 },
  { name: '南京', lat: 32.0603, lon: 118.7969 },
  { name: '苏州', lat: 31.2989, lon: 120.5853, radiusKm: 65 },
  { name: '无锡', lat: 31.4912, lon: 120.3119, radiusKm: 60 },
  { name: '常州', lat: 31.8112, lon: 119.9741 },
  { name: '扬州', lat: 32.3942, lon: 119.4129 },
  { name: '镇江', lat: 32.1879, lon: 119.4258 },
  { name: '南通', lat: 31.9802, lon: 120.8943 },
  { name: '徐州', lat: 34.2058, lon: 117.2841 },
  { name: '连云港', lat: 34.5967, lon: 119.2216 },
  { name: '盐城', lat: 33.3474, lon: 120.1636 },
  { name: '淮安', lat: 33.6104, lon: 119.0153 },
  { name: '合肥', lat: 31.8206, lon: 117.2272 },
  { name: '芜湖', lat: 31.3529, lon: 118.4329 },
  { name: '黄山', lat: 29.7147, lon: 118.3375, radiusKm: 95 },
  { name: '福州', lat: 26.0745, lon: 119.2965 },
  { name: '厦门', lat: 24.4798, lon: 118.0894, radiusKm: 60 },
  { name: '泉州', lat: 24.8741, lon: 118.6757 },
  { name: '漳州', lat: 24.513, lon: 117.6471 },
  { name: '平潭', lat: 25.4987, lon: 119.7912, radiusKm: 45 },
  { name: '武夷山', lat: 27.756, lon: 118.0355, radiusKm: 80 },
  { name: '南昌', lat: 28.6829, lon: 115.8582 },
  { name: '九江', lat: 29.7051, lon: 116.0019 },
  { name: '景德镇', lat: 29.2688, lon: 117.1784 },
  { name: '婺源', lat: 29.2484, lon: 117.8617, radiusKm: 65 },
  { name: '上饶', lat: 28.4549, lon: 117.9434 },
  { name: '赣州', lat: 25.8311, lon: 114.935 },
  { name: '济南', lat: 36.6512, lon: 117.1201 },
  { name: '青岛', lat: 36.0671, lon: 120.3826 },
  { name: '烟台', lat: 37.4638, lon: 121.4479 },
  { name: '威海', lat: 37.5131, lon: 122.1204 },
  { name: '泰安', lat: 36.2003, lon: 117.0876 },
  { name: '曲阜', lat: 35.5809, lon: 116.9864 },
  { name: '临沂', lat: 35.1047, lon: 118.3564 },
  { name: '日照', lat: 35.4164, lon: 119.5269 },
  { name: '淄博', lat: 36.8135, lon: 118.0549 },
  { name: '潍坊', lat: 36.7067, lon: 119.1618 },

  // 华中 / 华北 / 东北
  { name: '武汉', lat: 30.5928, lon: 114.3055 },
  { name: '宜昌', lat: 30.6919, lon: 111.2865 },
  { name: '襄阳', lat: 32.0089, lon: 112.1224 },
  { name: '恩施', lat: 30.2722, lon: 109.4882, radiusKm: 100 },
  { name: '神农架', lat: 31.7445, lon: 110.6758, radiusKm: 75 },
  { name: '长沙', lat: 28.2282, lon: 112.9388 },
  { name: '张家界', lat: 29.1171, lon: 110.4792, radiusKm: 95 },
  { name: '凤凰古城', lat: 27.9484, lon: 109.5993, radiusKm: 60 },
  { name: '衡阳', lat: 26.8938, lon: 112.5719 },
  { name: '岳阳', lat: 29.3571, lon: 113.1289 },
  { name: '郑州', lat: 34.7466, lon: 113.6253 },
  { name: '洛阳', lat: 34.6197, lon: 112.454 },
  { name: '开封', lat: 34.7972, lon: 114.3076 },
  { name: '石家庄', lat: 38.0428, lon: 114.5149 },
  { name: '秦皇岛', lat: 39.9354, lon: 119.5996 },
  { name: '承德', lat: 40.9515, lon: 117.9634, radiusKm: 100 },
  { name: '保定', lat: 38.874, lon: 115.4646 },
  { name: '唐山', lat: 39.6305, lon: 118.1802 },
  { name: '张家口', lat: 40.7676, lon: 114.8863, radiusKm: 100 },
  { name: '太原', lat: 37.8706, lon: 112.5489 },
  { name: '大同', lat: 40.0768, lon: 113.3001 },
  { name: '平遥', lat: 37.2007, lon: 112.1783, radiusKm: 60 },
  { name: '呼和浩特', lat: 40.8414, lon: 111.7519, radiusKm: 100 },
  { name: '呼伦贝尔', lat: 49.2116, lon: 119.7657, radiusKm: 150 },
  { name: '沈阳', lat: 41.8057, lon: 123.4315 },
  { name: '大连', lat: 38.914, lon: 121.6147 },
  { name: '丹东', lat: 40.1273, lon: 124.3849 },
  { name: '长春', lat: 43.8171, lon: 125.3235 },
  { name: '延吉', lat: 42.8913, lon: 129.5089, radiusKm: 95 },
  { name: '长白山', lat: 42.006, lon: 128.055, radiusKm: 95 },
  { name: '哈尔滨', lat: 45.8038, lon: 126.5349, radiusKm: 100 },
  { name: '漠河', lat: 52.972, lon: 122.5363, radiusKm: 140 },

  // 西南 / 西北 / 广西 / 海南
  { name: '成都', lat: 30.5728, lon: 104.0668 },
  { name: '九寨沟', lat: 33.26, lon: 103.9186, radiusKm: 110 },
  { name: '稻城亚丁', lat: 28.4586, lon: 100.3249, radiusKm: 110 },
  { name: '乐山', lat: 29.5521, lon: 103.7656 },
  { name: '绵阳', lat: 31.4675, lon: 104.6791 },
  { name: '康定', lat: 30.0499, lon: 101.9624, radiusKm: 100 },
  { name: '昆明', lat: 24.8801, lon: 102.8329 },
  { name: '大理', lat: 25.6065, lon: 100.2676, radiusKm: 95 },
  { name: '丽江', lat: 26.855, lon: 100.2277, radiusKm: 95 },
  { name: '香格里拉', lat: 27.8269, lon: 99.706, radiusKm: 110 },
  { name: '西双版纳', lat: 22.0082, lon: 100.7974, radiusKm: 110 },
  { name: '腾冲', lat: 25.0206, lon: 98.4906, radiusKm: 90 },
  { name: '贵阳', lat: 26.647, lon: 106.6302 },
  { name: '安顺', lat: 26.2537, lon: 105.9462 },
  { name: '荔波', lat: 25.4119, lon: 107.8837, radiusKm: 80 },
  { name: '拉萨', lat: 29.65, lon: 91.1, radiusKm: 120 },
  { name: '林芝', lat: 29.6491, lon: 94.3615, radiusKm: 130 },
  { name: '日喀则', lat: 29.2669, lon: 88.8806, radiusKm: 130 },
  { name: '南宁', lat: 22.817, lon: 108.3665 },
  { name: '桂林', lat: 25.2736, lon: 110.2902 },
  { name: '阳朔', lat: 24.7784, lon: 110.4966, radiusKm: 45 },
  { name: '北海', lat: 21.4813, lon: 109.1199 },
  { name: '柳州', lat: 24.3255, lon: 109.4159 },
  { name: '海口', lat: 20.044, lon: 110.1983 },
  { name: '三亚', lat: 18.2528, lon: 109.512, radiusKm: 85 },
  { name: '万宁', lat: 18.7953, lon: 110.391, radiusKm: 60 },
  { name: '西安', lat: 34.3416, lon: 108.9398 },
  { name: '延安', lat: 36.5853, lon: 109.4898, radiusKm: 100 },
  { name: '兰州', lat: 36.0611, lon: 103.8343 },
  { name: '敦煌', lat: 40.1421, lon: 94.6619, radiusKm: 130 },
  { name: '张掖', lat: 38.9259, lon: 100.4498, radiusKm: 110 },
  { name: '嘉峪关', lat: 39.772, lon: 98.2892, radiusKm: 100 },
  { name: '天水', lat: 34.5809, lon: 105.7249 },
  { name: '甘南', lat: 34.9833, lon: 102.9113, radiusKm: 120 },
  { name: '西宁', lat: 36.6171, lon: 101.7782 },
  { name: '青海湖', lat: 36.8975, lon: 100.1835, radiusKm: 110 },
  { name: '茶卡盐湖', lat: 36.754, lon: 99.085, radiusKm: 110 },
  { name: '银川', lat: 38.4872, lon: 106.2309 },
  { name: '中卫', lat: 37.5149, lon: 105.1968, radiusKm: 100 },
  { name: '乌鲁木齐', lat: 43.8256, lon: 87.6168, radiusKm: 120 },
  { name: '伊犁', lat: 43.9169, lon: 81.3241, radiusKm: 150 },
  { name: '喀什', lat: 39.4677, lon: 75.9897, radiusKm: 150 },
  { name: '阿勒泰', lat: 47.8449, lon: 88.1413, radiusKm: 160 },
  { name: '吐鲁番', lat: 42.9513, lon: 89.1895, radiusKm: 110 },

  // 日韩 / 东南亚 / 南亚
  { name: '东京', lat: 35.6762, lon: 139.6503, radiusKm: 80 },
  { name: '横滨', lat: 35.4437, lon: 139.638, radiusKm: 40 },
  { name: '镰仓', lat: 35.3192, lon: 139.5467, radiusKm: 30 },
  { name: '富士山', lat: 35.3606, lon: 138.7274, radiusKm: 55 },
  { name: '京都', lat: 35.0116, lon: 135.7681, radiusKm: 45 },
  { name: '大阪', lat: 34.6937, lon: 135.5023, radiusKm: 55 },
  { name: '奈良', lat: 34.6851, lon: 135.8048, radiusKm: 35 },
  { name: '神户', lat: 34.6901, lon: 135.1955, radiusKm: 40 },
  { name: '名古屋', lat: 35.1815, lon: 136.9066 },
  { name: '札幌', lat: 43.0618, lon: 141.3545, radiusKm: 95 },
  { name: '小樽', lat: 43.1907, lon: 140.9947, radiusKm: 35 },
  { name: '函馆', lat: 41.7687, lon: 140.7288 },
  { name: '福冈', lat: 33.5902, lon: 130.4017 },
  { name: '冲绳', lat: 26.2124, lon: 127.6809, radiusKm: 95 },
  { name: '首尔', lat: 37.5665, lon: 126.978, radiusKm: 80 },
  { name: '釜山', lat: 35.1796, lon: 129.0756 },
  { name: '济州岛', lat: 33.4996, lon: 126.5312, radiusKm: 75 },
  { name: '新加坡', lat: 1.3521, lon: 103.8198, radiusKm: 55 },
  { name: '吉隆坡', lat: 3.139, lon: 101.6869, radiusKm: 75 },
  { name: '槟城', lat: 5.4164, lon: 100.3327, radiusKm: 55 },
  { name: '亚庇', lat: 5.9804, lon: 116.0735, radiusKm: 85 },
  { name: '曼谷', lat: 13.7563, lon: 100.5018 },
  { name: '清迈', lat: 18.7883, lon: 98.9853 },
  { name: '普吉岛', lat: 7.8804, lon: 98.3923, radiusKm: 75 },
  { name: '苏梅岛', lat: 9.512, lon: 100.0136, radiusKm: 55 },
  { name: '巴厘岛', lat: -8.3405, lon: 115.092, radiusKm: 95 },
  { name: '河内', lat: 21.0285, lon: 105.8542 },
  { name: '胡志明市', lat: 10.8231, lon: 106.6297 },
  { name: '富国岛', lat: 10.2899, lon: 103.984, radiusKm: 65 },
  { name: '马尼拉', lat: 14.5995, lon: 120.9842 },
  { name: '长滩岛', lat: 11.9674, lon: 121.9248, radiusKm: 55 },
  { name: '马累', lat: 4.1755, lon: 73.5093, radiusKm: 120 },
  { name: '加德满都', lat: 27.7172, lon: 85.324, radiusKm: 95 },

  // 欧洲 / 冰岛 / 大洋洲 / 美洲 / 中东
  { name: '雷克雅未克', lat: 64.1466, lon: -21.9426, radiusKm: 120 },
  { name: '伦敦', lat: 51.5074, lon: -0.1278, radiusKm: 85 },
  { name: '爱丁堡', lat: 55.9533, lon: -3.1883, radiusKm: 75 },
  { name: '巴黎', lat: 48.8566, lon: 2.3522, radiusKm: 85 },
  { name: '尼斯', lat: 43.7102, lon: 7.262, radiusKm: 70 },
  { name: '阿姆斯特丹', lat: 52.3676, lon: 4.9041, radiusKm: 65 },
  { name: '布鲁塞尔', lat: 50.8503, lon: 4.3517 },
  { name: '柏林', lat: 52.52, lon: 13.405 },
  { name: '慕尼黑', lat: 48.1351, lon: 11.582 },
  { name: '法兰克福', lat: 50.1109, lon: 8.6821 },
  { name: '苏黎世', lat: 47.3769, lon: 8.5417 },
  { name: '日内瓦', lat: 46.2044, lon: 6.1432 },
  { name: '因特拉肯', lat: 46.6863, lon: 7.8632, radiusKm: 75 },
  { name: '维也纳', lat: 48.2082, lon: 16.3738 },
  { name: '布拉格', lat: 50.0755, lon: 14.4378 },
  { name: '罗马', lat: 41.9028, lon: 12.4964 },
  { name: '米兰', lat: 45.4642, lon: 9.19 },
  { name: '佛罗伦萨', lat: 43.7696, lon: 11.2558 },
  { name: '威尼斯', lat: 45.4408, lon: 12.3155, radiusKm: 65 },
  { name: '马德里', lat: 40.4168, lon: -3.7038 },
  { name: '巴塞罗那', lat: 41.3874, lon: 2.1686 },
  { name: '里斯本', lat: 38.7223, lon: -9.1393 },
  { name: '雅典', lat: 37.9838, lon: 23.7275 },
  { name: '圣托里尼', lat: 36.3932, lon: 25.4615, radiusKm: 75 },
  { name: '斯德哥尔摩', lat: 59.3293, lon: 18.0686 },
  { name: '哥本哈根', lat: 55.6761, lon: 12.5683 },
  { name: '奥斯陆', lat: 59.9139, lon: 10.7522 },
  { name: '特罗姆瑟', lat: 69.6492, lon: 18.9553, radiusKm: 130 },
  { name: '赫尔辛基', lat: 60.1699, lon: 24.9384 },
  { name: '罗瓦涅米', lat: 66.5039, lon: 25.7294, radiusKm: 130 },
  { name: '伊斯坦布尔', lat: 41.0082, lon: 28.9784 },
  { name: '迪拜', lat: 25.2048, lon: 55.2708, radiusKm: 90 },
  { name: '阿布扎比', lat: 24.4539, lon: 54.3773, radiusKm: 80 },
  { name: '纽约', lat: 40.7128, lon: -74.006, radiusKm: 90 },
  { name: '波士顿', lat: 42.3601, lon: -71.0589 },
  { name: '华盛顿', lat: 38.9072, lon: -77.0369 },
  { name: '芝加哥', lat: 41.8781, lon: -87.6298 },
  { name: '旧金山', lat: 37.7749, lon: -122.4194 },
  { name: '洛杉矶', lat: 34.0522, lon: -118.2437, radiusKm: 95 },
  { name: '西雅图', lat: 47.6062, lon: -122.3321 },
  { name: '多伦多', lat: 43.6532, lon: -79.3832 },
  { name: '温哥华', lat: 49.2827, lon: -123.1207 },
  { name: '班夫', lat: 51.1784, lon: -115.5708, radiusKm: 120 },
  { name: '悉尼', lat: -33.8688, lon: 151.2093, radiusKm: 90 },
  { name: '墨尔本', lat: -37.8136, lon: 144.9631, radiusKm: 90 },
  { name: '奥克兰', lat: -36.8509, lon: 174.7645, radiusKm: 85 },
  { name: '皇后镇', lat: -45.0312, lon: 168.6626, radiusKm: 110 },
]

const DEG_TO_RAD = Math.PI / 180
const EARTH_RADIUS_KM = 6371

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD
  const dLon = (lon2 - lon1) * DEG_TO_RAD
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function lookupCityByCoords(lat: number, lon: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  // Reject Null Island (0, 0) often left as default by stripped cameras
  if (Math.abs(lat) < 0.01 && Math.abs(lon) < 0.01) return null

  let bestName: string | null = null
  let bestDist = Infinity

  for (const city of CITIES) {
    const limit = city.radiusKm ?? 85
    if (Math.abs(city.lat - lat) > 2.2) continue
    const dist = haversineKm(lat, lon, city.lat, city.lon)
    if (dist <= limit && dist < bestDist) {
      bestDist = dist
      bestName = city.name
    }
  }

  return bestName
}

export function getCityCoords(name: string): { lat: number; lon: number } | null {
  const trimmed = name.trim()
  if (!trimmed) return null
  const exact = CITIES.find((c) => c.name === trimmed)
  if (exact) return { lat: exact.lat, lon: exact.lon }
  const partial = CITIES.find((c) => trimmed.includes(c.name) || c.name.includes(trimmed))
  return partial ? { lat: partial.lat, lon: partial.lon } : null
}
