export type PetOutfit =
  | 'default'
  | 'cozy'
  | 'flowers'
  | 'starlight'
  | 'sailor'
  | 'hanfu'
  | 'pajamas'
  | 'street'

export type PetExpression = 'open' | 'blink' | 'happy' | 'sleep' | 'wide'
export type PetPose = 'stand' | 'walk' | 'hug' | 'flower' | 'drink' | 'celebrate' | 'carried' | 'sleep'

export interface PetOutfitMeta {
  id: PetOutfit
  name: string
  icon: string
  whisper: string
  swatches: [string, string]
}

export const PET_OUTFITS: readonly PetOutfitMeta[] = [
  {
    id: 'default',
    name: '日常本色',
    icon: '🖤',
    whisper: '换回日常穿搭啦 ✦',
    swatches: ['#1D1B1F', '#2D3A4F'],
  },
  {
    id: 'cozy',
    name: '焦糖大衣',
    icon: '🧥',
    whisper: '换上冬日焦糖大衣啦 🧣',
    swatches: ['#B88655', '#5C4438'],
  },
  {
    id: 'flowers',
    name: '春日碎花',
    icon: '❀',
    whisper: '换上春日碎花背带裙啦 ❀',
    swatches: ['#D97A73', '#638B72'],
  },
  {
    id: 'starlight',
    name: '星夜礼服',
    icon: '✦',
    whisper: '换上星夜礼服并点亮提灯啦 ✦',
    swatches: ['#202C4A', '#E2B278'],
  },
  {
    id: 'sailor',
    name: '海风学院',
    icon: '⚓',
    whisper: '换上海风学院水手服啦 ⚓',
    swatches: ['#F6F1E7', '#253D63'],
  },
  {
    id: 'hanfu',
    name: '青瓷汉服',
    icon: '🪷',
    whisper: '换上青瓷汉服出门踏春啦 🪷',
    swatches: ['#7BA692', '#354D73'],
  },
  {
    id: 'pajamas',
    name: '软绵睡衣',
    icon: '☁',
    whisper: '换上软绵绵的睡衣准备晚安啦 ☁',
    swatches: ['#F2B8B8', '#8EB8D9'],
  },
  {
    id: 'street',
    name: '复古工装',
    icon: '🎧',
    whisper: '换上牛仔棒球服去压马路啦 🎧',
    swatches: ['#4B6E94', '#C8685A'],
  },
] as const

export interface SpriteRenderProps {
  expression?: PetExpression
  pose?: PetPose
  stepFrame?: 0 | 1
  blush?: boolean
  facingLeft?: boolean
  outfit?: PetOutfit
  className?: string
}

/** Tiny crisp 7×6 pixel heart icon. */
export function PixelHeart({ className = '', tone = '#C8685A' }: { className?: string; tone?: string }) {
  return (
    <svg viewBox="0 0 7 6" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="1" y="0" width="2" height="1" fill={tone} />
      <rect x="4" y="0" width="2" height="1" fill={tone} />
      <rect x="0" y="1" width="7" height="2" fill={tone} />
      <rect x="1" y="3" width="5" height="1" fill={tone} />
      <rect x="2" y="4" width="3" height="1" fill={tone} />
      <rect x="3" y="5" width="1" height="1" fill={tone} />
      <rect x="1" y="1" width="1" height="1" fill="#FFFDF9" fillOpacity="0.65" />
    </svg>
  )
}

/** Crisp 9×11 pixel rose flower prop. */
export function PixelFlower({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 9 11" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="3" y="0" width="3" height="1" fill="#E38474" />
      <rect x="2" y="1" width="5" height="3" fill="#C8685A" />
      <rect x="3" y="1" width="2" height="1" fill="#F2B1A4" />
      <rect x="4" y="2" width="1" height="1" fill="#E2B278" />
      <rect x="3" y="4" width="3" height="1" fill="#A6483C" />
      <rect x="4" y="5" width="1" height="5" fill="#5A8368" />
      <rect x="2" y="6" width="2" height="1" fill="#6E9A7D" />
      <rect x="5" y="7" width="2" height="1" fill="#6E9A7D" />
      <rect x="4" y="10" width="1" height="1" fill="#466952" />
    </svg>
  )
}

/** Crisp 5×5 floating flower petal prop. */
export function PixelPetal({ className = '', tone = '#F2B1A4' }: { className?: string; tone?: string }) {
  return (
    <svg viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="2" y="0" width="2" height="1" fill={tone} />
      <rect x="1" y="1" width="3" height="2" fill={tone} />
      <rect x="0" y="2" width="2" height="2" fill={tone} fillOpacity="0.85" />
      <rect x="2" y="1" width="1" height="1" fill="#FFFDF9" fillOpacity="0.65" />
    </svg>
  )
}

/** Crisp 8×10 pixel steaming warm cup prop. */
export function PixelCup({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 10" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="2" y="0" width="1" height="2" fill="#FFFDF9" fillOpacity="0.7" />
      <rect x="5" y="1" width="1" height="2" fill="#FFFDF9" fillOpacity="0.55" />
      <rect x="1" y="4" width="5" height="1" fill="#FFFDF9" />
      <rect x="1" y="5" width="5" height="4" fill="#EAE1D5" />
      <rect x="2" y="6" width="3" height="2" fill="#C9975B" />
      <rect x="6" y="5" width="1" height="3" fill="#D5C7B6" />
      <rect x="2" y="9" width="3" height="1" fill="#C2B19D" />
    </svg>
  )
}

/** Crisp 7×7 pixel sparkle star. */
export function PixelSparkle({ className = '', tone = '#E2B278' }: { className?: string; tone?: string }) {
  return (
    <svg viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="3" y="0" width="1" height="7" fill={tone} />
      <rect x="0" y="3" width="7" height="1" fill={tone} />
      <rect x="2" y="2" width="3" height="3" fill={tone} fillOpacity="0.6" />
      <rect x="3" y="3" width="1" height="1" fill="#FFFDF9" />
    </svg>
  )
}

/** Crisp 8×11 glowing golden pixel lantern. */
export function PixelLantern({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 11" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="3" y="0" width="2" height="2" fill="#6E5D52" />
      <rect x="2" y="2" width="4" height="1" fill="#463C37" />
      <rect x="1" y="3" width="6" height="6" fill="#E2B278" fillOpacity="0.32" />
      <rect x="2" y="3" width="4" height="6" fill="#F6D59B" />
      <rect x="3" y="4" width="2" height="3" fill="#FFF8E2" />
      <rect x="2" y="9" width="4" height="1" fill="#463C37" />
    </svg>
  )
}

function EyePair({ expression }: { expression: PetExpression }) {
  if (expression === 'blink' || expression === 'sleep') {
    return (
      <>
        <rect x="8" y="10" width="2" height="1" fill="#1E1715" />
        <rect x="14" y="10" width="2" height="1" fill="#1E1715" />
      </>
    )
  }
  if (expression === 'happy') {
    return (
      <>
        <rect x="7" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="8" y="9" width="1" height="1" fill="#1E1715" />
        <rect x="9" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="14" y="10" width="1" height="1" fill="#1E1715" />
        <rect x="15" y="9" width="1" height="1" fill="#1E1715" />
        <rect x="16" y="10" width="1" height="1" fill="#1E1715" />
      </>
    )
  }
  return (
    <>
      <rect x="8" y="9" width="2" height="2" fill="#1E1715" />
      <rect x="8" y="9" width="1" height="1" fill="#FFFDF9" />
      <rect x="14" y="9" width="2" height="2" fill="#1E1715" />
      <rect x="14" y="9" width="1" height="1" fill="#FFFDF9" />
    </>
  )
}

interface OutfitColors {
  sleeve: string
  cuff?: string
  shoe: string
}

const GIRL_OUTFIT_COLORS: Record<PetOutfit, OutfitColors> = {
  default: { sleeve: '#1D1B1F', shoe: '#2A211C' },
  cozy: { sleeve: '#B88655', cuff: '#FAF1E4', shoe: '#5E3A28' },
  flowers: { sleeve: '#FFF8F0', cuff: '#F0DFD3', shoe: '#8C4E45' },
  starlight: { sleeve: '#202C4A', cuff: '#E2B278', shoe: '#1A233A' },
  sailor: { sleeve: '#FAF5EB', cuff: '#253D63', shoe: '#242C3D' },
  hanfu: { sleeve: '#FAF7F0', cuff: '#82AE99', shoe: '#D47B72' },
  pajamas: { sleeve: '#F5C4C4', cuff: '#FFF8F5', shoe: '#F2A2A2' },
  street: { sleeve: '#4B6E94', cuff: '#7094B8', shoe: '#FFFDF9' },
}

const BOY_OUTFIT_COLORS: Record<PetOutfit, OutfitColors> = {
  default: { sleeve: '#2D3A4F', shoe: '#EAE1D5' },
  cozy: { sleeve: '#634A3D', cuff: '#EAE0D2', shoe: '#3B2820' },
  flowers: { sleeve: '#FAF7F0', cuff: '#638B72', shoe: '#6B5240' },
  starlight: { sleeve: '#1D2233', cuff: '#FFFDF9', shoe: '#161822' },
  sailor: { sleeve: '#F7F2E8', cuff: '#253D63', shoe: '#38465C' },
  hanfu: { sleeve: '#F4F7FA', cuff: '#354D73', shoe: '#26364F' },
  pajamas: { sleeve: '#96BEDE', cuff: '#FFFDF9', shoe: '#84AED1' },
  street: { sleeve: '#F5EFE6', cuff: '#C8685A', shoe: '#C8685A' },
}

/**
 * Bespoke 24×28 Girl pixel sprite modeled on reference photo:
 * jet-black shoulder-length bob, airy wispy bangs, plus 8 distinctive outfits.
 */
export function PixelGirlSprite({
  expression = 'open',
  pose = 'stand',
  stepFrame = 0,
  blush = false,
  facingLeft = false,
  outfit = 'default',
  className = '',
}: SpriteRenderProps) {
  const shiftL = pose === 'walk' && stepFrame === 1
  const shiftR = pose === 'walk' && stepFrame === 0
  const carriedKick = pose === 'carried'
  const colors = GIRL_OUTFIT_COLORS[outfit]
  const sleeveFill = colors.sleeve

  return (
    <svg
      viewBox="0 0 24 28"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
      style={facingLeft ? { transform: 'scaleX(-1)' } : undefined}
    >
      {/* Headwear layers behind/above crown */}
      {outfit === 'cozy' && (
        <>
          {/* Warm cream beret */}
          <rect x="8" y="0" width="8" height="1" fill="#E8D8C6" />
          <rect x="6" y="1" width="12" height="2" fill="#F8EEE2" />
          <rect x="11" y="0" width="2" height="1" fill="#C9975B" />
        </>
      )}
      {outfit === 'pajamas' && (
        <>
          {/* Bunny ear headband */}
          <rect x="7" y="0" width="2" height="3" fill="#F7C6CA" />
          <rect x="15" y="0" width="2" height="3" fill="#F7C6CA" />
          <rect x="7" y="1" width="1" height="1" fill="#FFFDF9" />
          <rect x="16" y="1" width="1" height="1" fill="#FFFDF9" />
        </>
      )}

      {/* Back/shoulder-length silky black medium hair (matches collarbone length!) */}
      <rect x="7" y="2" width="10" height="1" fill="#171417" />
      <rect x="5" y="3" width="14" height="2" fill="#171417" />
      <rect x="8" y="3" width="8" height="1" fill="#352B2E" />
      <rect x="4" y="5" width="16" height="9" fill="#171417" />
      <rect x="4" y="14" width="3" height="6" fill="#171417" />
      <rect x="17" y="14" width="3" height="6" fill="#171417" />
      <rect x="5" y="20" width="2" height="1" fill="#0F0D10" />
      <rect x="17" y="20" width="2" height="1" fill="#0F0D10" />

      {/* Face base + neck */}
      <rect x="7" y="5" width="10" height="8" fill="#FBE2CF" />
      <rect x="8" y="13" width="8" height="2" fill="#FBE2CF" />
      <rect x="9" y="14" width="6" height="1" fill="#ECC5AA" />
      <rect x="10" y="15" width="4" height="1" fill="#ECC5AA" />

      {/* Airy wispy bangs */}
      <rect x="7" y="5" width="2" height="3" fill="#171417" />
      <rect x="10" y="5" width="1" height="3" fill="#171417" />
      <rect x="12" y="5" width="2" height="3" fill="#171417" />
      <rect x="15" y="5" width="2" height="3" fill="#171417" />

      {/* Soft brows */}
      <rect x="8" y="8" width="2" height="1" fill="#3A2D2A" fillOpacity="0.65" />
      <rect x="14" y="8" width="2" height="1" fill="#3A2D2A" fillOpacity="0.65" />

      {/* Eyes */}
      <EyePair expression={expression} />

      {/* Soft rosy cheeks */}
      <rect x="7" y="11" width="2" height="1" fill={blush ? '#E6766E' : '#F1A19A'} />
      <rect x="15" y="11" width="2" height="1" fill={blush ? '#E6766E' : '#F1A19A'} />

      {/* Smile */}
      {expression === 'happy' || pose === 'celebrate' ? (
        <>
          <rect x="10" y="12" width="4" height="1" fill="#D97B73" />
          <rect x="11" y="13" width="2" height="1" fill="#E8948C" />
        </>
      ) : (
        <rect x="11" y="13" width="2" height="1" fill="#D9867E" />
      )}

      {/* Hair accessories per outfit */}
      {outfit === 'flowers' && (
        <>
          <rect x="7" y="3" width="10" height="1" fill="#638B72" />
          <rect x="14" y="2" width="3" height="2" fill="#FFFDF9" />
          <rect x="15" y="3" width="1" height="1" fill="#C8685A" />
          <rect x="8" y="2" width="2" height="2" fill="#F2B1A4" />
        </>
      )}
      {outfit === 'starlight' && (
        <>
          <rect x="9" y="2" width="6" height="1" fill="#E2B278" />
          <rect x="11" y="1" width="2" height="2" fill="#FFF3C8" />
        </>
      )}
      {outfit === 'sailor' && (
        <>
          {/* Side navy bow clip */}
          <rect x="15" y="4" width="3" height="1" fill="#253D63" />
          <rect x="16" y="3" width="1" height="3" fill="#C8685A" />
        </>
      )}
      {outfit === 'hanfu' && (
        <>
          {/* Twin jade & pearl hairpins */}
          <rect x="5" y="3" width="2" height="2" fill="#9FD1BA" />
          <rect x="17" y="3" width="2" height="2" fill="#9FD1BA" />
          <rect x="5" y="4" width="1" height="1" fill="#FFFDF9" />
          <rect x="18" y="4" width="1" height="1" fill="#FFFDF9" />
        </>
      )}
      {outfit === 'street' && (
        <>
          {/* Retro coral/silver headphones over bob */}
          <rect x="7" y="1" width="10" height="1" fill="#3B3D47" />
          <rect x="4" y="6" width="2" height="4" fill="#C8685A" />
          <rect x="18" y="6" width="2" height="4" fill="#C8685A" />
          <rect x="4" y="7" width="1" height="2" fill="#EAE1D5" />
          <rect x="19" y="7" width="1" height="2" fill="#EAE1D5" />
        </>
      )}

      {/* === Torso & Skirt per outfit === */}
      {outfit === 'default' && (
        <>
          {/* Charcoal knit sweater + silver necklace + ivory pleated skirt */}
          <rect x="7" y="16" width="10" height="5" fill="#1D1B1F" />
          <rect x="8" y="16" width="8" height="1" fill="#2C2830" />
          <rect x="10" y="16" width="1" height="1" fill="#CFC7BE" />
          <rect x="13" y="16" width="1" height="1" fill="#CFC7BE" />
          <rect x="11" y="17" width="2" height="1" fill="#EFE8DF" />
          <rect x="6" y="21" width="12" height="3" fill="#EAE1D5" />
          <rect x="8" y="21" width="1" height="3" fill="#D4C5B4" />
          <rect x="12" y="21" width="1" height="3" fill="#D4C5B4" />
          <rect x="15" y="21" width="1" height="3" fill="#D4C5B4" />
        </>
      )}

      {outfit === 'cozy' && (
        <>
          {/* Camel long double-breasted coat + cream turtleneck + terracotta scarf */}
          <rect x="6" y="16" width="12" height="8" fill="#B88655" />
          <rect x="10" y="16" width="4" height="2" fill="#F8EEE2" />
          <rect x="11" y="18" width="2" height="6" fill="#A07043" />
          <rect x="9" y="19" width="1" height="1" fill="#463326" />
          <rect x="14" y="19" width="1" height="1" fill="#463326" />
          <rect x="9" y="21" width="1" height="1" fill="#463326" />
          <rect x="14" y="21" width="1" height="1" fill="#463326" />
          {/* Terracotta knit scarf */}
          <rect x="8" y="15" width="8" height="2" fill="#C8685A" />
          <rect x="13" y="17" width="2" height="3" fill="#B55447" />
        </>
      )}

      {outfit === 'flowers' && (
        <>
          {/* Cream blouse + rose-pink suspender sundress with tiny flowers */}
          <rect x="7" y="16" width="10" height="5" fill="#FFF8F0" />
          <rect x="8" y="16" width="2" height="5" fill="#D97A73" />
          <rect x="14" y="16" width="2" height="5" fill="#D97A73" />
          <rect x="8" y="18" width="8" height="3" fill="#D97A73" />
          <rect x="6" y="21" width="12" height="3" fill="#E38B83" />
          <rect x="8" y="22" width="1" height="1" fill="#FFFDF9" />
          <rect x="12" y="21" width="1" height="1" fill="#FFF3C8" />
          <rect x="15" y="22" width="1" height="1" fill="#FFFDF9" />
        </>
      )}

      {outfit === 'starlight' && (
        <>
          {/* Midnight velvet gown + champagne gold sash & starry hem */}
          <rect x="7" y="16" width="10" height="4" fill="#202C4A" />
          <rect x="10" y="16" width="4" height="1" fill="#FBE2CF" />
          <rect x="7" y="19" width="10" height="1" fill="#E2B278" />
          <rect x="5" y="20" width="14" height="4" fill="#1A243D" />
          <rect x="7" y="22" width="1" height="1" fill="#FFF3C8" />
          <rect x="11" y="21" width="1" height="1" fill="#E2B278" />
          <rect x="15" y="23" width="1" height="1" fill="#FFF3C8" />
        </>
      )}

      {outfit === 'sailor' && (
        <>
          {/* Ivory sailor blouse + navy double collar + red bow + navy pleated skirt */}
          <rect x="7" y="16" width="10" height="5" fill="#FAF5EB" />
          <rect x="7" y="16" width="3" height="2" fill="#253D63" />
          <rect x="14" y="16" width="3" height="2" fill="#253D63" />
          <rect x="8" y="16" width="2" height="1" fill="#FFFDF9" />
          <rect x="14" y="16" width="2" height="1" fill="#FFFDF9" />
          <rect x="11" y="17" width="2" height="2" fill="#C84640" />
          <rect x="11" y="19" width="2" height="1" fill="#A6342F" />
          <rect x="6" y="21" width="12" height="3" fill="#253D63" />
          <rect x="6" y="23" width="12" height="1" fill="#FAF5EB" />
        </>
      )}

      {outfit === 'hanfu' && (
        <>
          {/* Cloud-white cross-collar ruqun + celadon flowing skirt + crimson ribbon */}
          <rect x="7" y="16" width="10" height="4" fill="#FAF7F0" />
          <rect x="9" y="16" width="5" height="1" fill="#82AE99" />
          <rect x="10" y="17" width="3" height="1" fill="#82AE99" />
          <rect x="7" y="19" width="10" height="1" fill="#C8685A" />
          <rect x="5" y="20" width="14" height="4" fill="#7BA692" />
          <rect x="8" y="20" width="8" height="4" fill="#A3CBB8" />
          <rect x="11" y="20" width="2" height="4" fill="#F2CFC7" />
        </>
      )}

      {outfit === 'pajamas' && (
        <>
          {/* Blush-pink cloud-dot pajama top + cream collar + pink bottoms */}
          <rect x="7" y="16" width="10" height="5" fill="#F5C4C4" />
          <rect x="9" y="16" width="6" height="1" fill="#FFFDF9" />
          <rect x="11" y="17" width="2" height="4" fill="#FCE2E2" />
          <rect x="11" y="18" width="1" height="1" fill="#D98686" />
          <rect x="11" y="20" width="1" height="1" fill="#D98686" />
          <rect x="8" y="18" width="1" height="1" fill="#FFFDF9" />
          <rect x="15" y="19" width="1" height="1" fill="#FFFDF9" />
          <rect x="7" y="21" width="10" height="3" fill="#EDB0B0" />
        </>
      )}

      {outfit === 'street' && (
        <>
          {/* Washed denim jacket over white tee + terracotta plaid skirt */}
          <rect x="7" y="16" width="10" height="5" fill="#4B6E94" />
          <rect x="10" y="16" width="4" height="5" fill="#FFFDF9" />
          <rect x="11" y="18" width="2" height="1" fill="#C8685A" />
          <rect x="8" y="17" width="1" height="2" fill="#7094B8" />
          <rect x="15" y="17" width="1" height="2" fill="#7094B8" />
          <rect x="6" y="21" width="12" height="3" fill="#C8685A" />
          <rect x="8" y="21" width="1" height="3" fill="#3B2E2B" />
          <rect x="13" y="21" width="1" height="3" fill="#3B2E2B" />
          <rect x="6" y="22" width="12" height="1" fill="#E2B278" fillOpacity="0.55" />
        </>
      )}

      {/* Left arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="5" y="13" width="2" height="4" fill={sleeveFill} />
          <rect x="5" y="12" width="2" height="1" fill="#FBE2CF" />
        </>
      ) : (
        <>
          <rect x="5" y="16" width="2" height="4" fill={sleeveFill} />
          {colors.cuff && <rect x="5" y="19" width="2" height="1" fill={colors.cuff} />}
          <rect x="5" y="20" width="2" height="1" fill="#FBE2CF" />
        </>
      )}

      {/* Right arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="17" y="13" width="2" height="4" fill={sleeveFill} />
          <rect x="17" y="12" width="2" height="1" fill="#FBE2CF" />
        </>
      ) : pose === 'hug' || pose === 'drink' ? (
        <>
          <rect x="17" y="16" width="3" height="2" fill={sleeveFill} />
          <rect x="19" y="16" width="2" height="2" fill="#FBE2CF" />
        </>
      ) : (
        <>
          <rect x="17" y="16" width="2" height="4" fill={sleeveFill} />
          {colors.cuff && <rect x="17" y="19" width="2" height="1" fill={colors.cuff} />}
          <rect x="17" y="20" width="2" height="1" fill="#FBE2CF" />
        </>
      )}

      {/* Legs / Socks & Shoes */}
      <rect
        x={carriedKick && stepFrame === 1 ? 7 : shiftL ? 7 : 8}
        y="24"
        width="2"
        height="2"
        fill={outfit === 'sailor' || outfit === 'street' ? '#FFFDF9' : outfit === 'pajamas' ? '#EDB0B0' : '#FBE2CF'}
      />
      <rect
        x={carriedKick && stepFrame === 0 ? 15 : shiftR ? 15 : 14}
        y="24"
        width="2"
        height="2"
        fill={outfit === 'sailor' || outfit === 'street' ? '#FFFDF9' : outfit === 'pajamas' ? '#EDB0B0' : '#FBE2CF'}
      />
      <rect
        x={carriedKick && stepFrame === 1 ? 6 : shiftL ? 7 : 8}
        y={carriedKick && stepFrame === 1 ? 25 : 26}
        width="3"
        height="2"
        fill={colors.shoe}
      />
      <rect
        x={carriedKick && stepFrame === 0 ? 15 : shiftR ? 14 : 14}
        y={carriedKick && stepFrame === 0 ? 25 : 26}
        width="3"
        height="2"
        fill={colors.shoe}
      />
    </svg>
  )
}

/**
 * Bespoke 24×28 Boy pixel sprite modeled on reference photo:
 * fluffy dark charcoal hair + wispy straight fringe + distinct eyebrows + 8 distinctive outfits.
 */
export function PixelBoySprite({
  expression = 'open',
  pose = 'stand',
  stepFrame = 0,
  blush = false,
  facingLeft = false,
  outfit = 'default',
  className = '',
}: SpriteRenderProps) {
  const shiftL = pose === 'walk' && stepFrame === 1
  const shiftR = pose === 'walk' && stepFrame === 0
  const carriedKick = pose === 'carried'
  const colors = BOY_OUTFIT_COLORS[outfit]
  const sleeveFill = colors.sleeve

  return (
    <svg
      viewBox="0 0 24 28"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
      style={facingLeft ? { transform: 'scaleX(-1)' } : undefined}
    >
      {/* Cute fluffy top hair tuft */}
      <rect x="11" y="0" width="2" height="1" fill="#312C2E" />
      <rect x="10" y="1" width="3" height="1" fill="#1B1819" />

      {/* Fluffy short charcoal hair */}
      <rect x="7" y="2" width="10" height="1" fill="#1B1819" />
      <rect x="5" y="3" width="14" height="3" fill="#1B1819" />
      <rect x="8" y="3" width="7" height="1" fill="#312C2E" />
      <rect x="10" y="4" width="3" height="1" fill="#433D40" />

      {/* Hair sides & peeking ears */}
      <rect x="5" y="6" width="2" height="3" fill="#1B1819" />
      <rect x="17" y="6" width="2" height="3" fill="#1B1819" />
      <rect x="5" y="9" width="2" height="2" fill="#ECC5AA" />
      <rect x="17" y="9" width="2" height="2" fill="#ECC5AA" />

      {/* Warm skin face & neck */}
      <rect x="7" y="6" width="10" height="7" fill="#F7D9C2" />
      <rect x="8" y="13" width="8" height="2" fill="#F7D9C2" />
      <rect x="9" y="14" width="6" height="1" fill="#E6BD9F" />
      <rect x="10" y="15" width="4" height="1" fill="#E6BD9F" />

      {/* Wispy straight fringe */}
      <rect x="7" y="6" width="2" height="1" fill="#1B1819" />
      <rect x="10" y="6" width="2" height="1" fill="#1B1819" />
      <rect x="13" y="6" width="2" height="1" fill="#1B1819" />
      <rect x="16" y="6" width="1" height="1" fill="#1B1819" />

      {/* Straight distinct dark eyebrows */}
      <rect x="7" y="7" width="3" height="1" fill="#1F1918" />
      <rect x="14" y="7" width="3" height="1" fill="#1F1918" />

      {/* Eyes */}
      <EyePair expression={expression} />

      {/* Soft blush */}
      <rect x="7" y="11" width="2" height="1" fill={blush ? '#E6766E' : '#EEAA9F'} />
      <rect x="15" y="11" width="2" height="1" fill={blush ? '#E6766E' : '#EEAA9F'} />

      {/* Mouth */}
      {expression === 'happy' || pose === 'celebrate' ? (
        <>
          <rect x="10" y="12" width="4" height="1" fill="#C97E70" />
          <rect x="11" y="13" width="2" height="1" fill="#DF9588" />
        </>
      ) : (
        <rect x="11" y="13" width="2" height="1" fill="#C98474" />
      )}

      {/* Headwear overlays */}
      {outfit === 'cozy' && (
        <>
          {/* Cozy slate knit beanie */}
          <rect x="6" y="1" width="12" height="2" fill="#463C37" />
          <rect x="5" y="3" width="14" height="2" fill="#63554E" />
        </>
      )}
      {outfit === 'hanfu' && (
        <>
          {/* Scholar top hair band */}
          <rect x="9" y="1" width="6" height="2" fill="#354D73" />
          <rect x="11" y="0" width="2" height="1" fill="#9FD1BA" />
        </>
      )}
      {outfit === 'pajamas' && (
        <>
          {/* Sleep mask propped on forehead */}
          <rect x="7" y="4" width="10" height="2" fill="#5D89B3" />
          <rect x="8" y="4" width="3" height="1" fill="#FFFDF9" />
          <rect x="13" y="4" width="3" height="1" fill="#FFFDF9" />
        </>
      )}
      {outfit === 'street' && (
        <>
          {/* Terracotta baseball cap */}
          <rect x="6" y="1" width="12" height="3" fill="#C8685A" />
          <rect x="5" y="4" width="14" height="1" fill="#A84C40" />
          <rect x="9" y="4" width="10" height="1" fill="#8C3D33" />
        </>
      )}

      {/* === Torso & Bottoms per outfit === */}
      {outfit === 'default' && (
        <>
          <rect x="7" y="16" width="10" height="6" fill="#2D3A4F" />
          <rect x="8" y="15" width="3" height="2" fill="#3D4E69" />
          <rect x="13" y="15" width="3" height="2" fill="#3D4E69" />
          <rect x="11" y="17" width="2" height="4" fill="#1E2839" />
          <rect x="11" y="18" width="1" height="1" fill="#111722" />
          <rect x="11" y="20" width="1" height="1" fill="#111722" />
          <rect x="7" y="22" width="10" height="2" fill="#2B2D34" />
        </>
      )}

      {outfit === 'cozy' && (
        <>
          {/* Cocoa long coat over cream turtleneck + champagne scarf */}
          <rect x="6" y="16" width="12" height="7" fill="#634A3D" />
          <rect x="10" y="16" width="4" height="6" fill="#F2E8DA" />
          <rect x="8" y="15" width="8" height="2" fill="#C9975B" />
          <rect x="9" y="17" width="2" height="3" fill="#B58246" />
          <rect x="7" y="23" width="10" height="1" fill="#3B3432" />
        </>
      )}

      {outfit === 'flowers' && (
        <>
          {/* Crisp white shirt + sage-green knit vest + khaki trousers */}
          <rect x="7" y="16" width="10" height="6" fill="#FAF7F0" />
          <rect x="8" y="17" width="8" height="5" fill="#638B72" />
          <rect x="10" y="16" width="4" height="2" fill="#FAF7F0" />
          <rect x="11" y="18" width="2" height="1" fill="#FAF7F0" />
          <rect x="14" y="18" width="2" height="2" fill="#E2B278" />
          <rect x="7" y="22" width="10" height="2" fill="#B39879" />
        </>
      )}

      {outfit === 'starlight' && (
        <>
          {/* Midnight tuxedo jacket + crisp shirt V + warm rose bow tie */}
          <rect x="7" y="16" width="10" height="6" fill="#1D2233" />
          <rect x="10" y="16" width="4" height="4" fill="#FFFDF9" />
          <rect x="11" y="16" width="2" height="1" fill="#C8685A" />
          <rect x="14" y="18" width="2" height="1" fill="#E2B278" />
          <rect x="7" y="22" width="10" height="2" fill="#191D2B" />
        </>
      )}

      {outfit === 'sailor' && (
        <>
          {/* Breton cream/navy striped sailor sweater + navy neckerchief + sand trousers */}
          <rect x="7" y="16" width="10" height="6" fill="#F7F2E8" />
          <rect x="7" y="18" width="10" height="1" fill="#253D63" />
          <rect x="7" y="20" width="10" height="1" fill="#253D63" />
          <rect x="9" y="15" width="6" height="2" fill="#253D63" />
          <rect x="11" y="17" width="2" height="2" fill="#253D63" />
          <rect x="7" y="22" width="10" height="2" fill="#C2AE92" />
        </>
      )}

      {outfit === 'hanfu' && (
        <>
          {/* Moon-white & ink-indigo cross-collar long robe + jade sash */}
          <rect x="6" y="16" width="12" height="7" fill="#354D73" />
          <rect x="9" y="16" width="6" height="3" fill="#F4F7FA" />
          <rect x="10" y="17" width="4" height="1" fill="#7BA692" />
          <rect x="6" y="19" width="12" height="1" fill="#9FD1BA" />
          <rect x="13" y="20" width="2" height="2" fill="#E2B278" />
          <rect x="7" y="23" width="10" height="1" fill="#293C59" />
        </>
      )}

      {outfit === 'pajamas' && (
        <>
          {/* Sky-blue striped pajama set with cream piping */}
          <rect x="7" y="16" width="10" height="6" fill="#96BEDE" />
          <rect x="9" y="16" width="6" height="1" fill="#FFFDF9" />
          <rect x="11" y="17" width="2" height="5" fill="#B6D6EF" />
          <rect x="11" y="18" width="1" height="1" fill="#5D89B3" />
          <rect x="11" y="20" width="1" height="1" fill="#5D89B3" />
          <rect x="7" y="22" width="10" height="2" fill="#84AED1" />
        </>
      )}

      {outfit === 'street' && (
        <>
          {/* Terracotta & cream varsity jacket + jeans */}
          <rect x="7" y="16" width="10" height="6" fill="#C8685A" />
          <rect x="10" y="16" width="4" height="6" fill="#F5EFE6" />
          <rect x="11" y="18" width="2" height="2" fill="#2D3A4F" />
          <rect x="7" y="21" width="10" height="1" fill="#EAE1D5" />
          <rect x="7" y="22" width="10" height="2" fill="#395273" />
        </>
      )}

      {/* Left arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="5" y="13" width="2" height="4" fill={sleeveFill} />
          <rect x="5" y="12" width="2" height="1" fill="#F7D9C2" />
        </>
      ) : pose === 'hug' || pose === 'flower' || pose === 'drink' ? (
        <>
          <rect x="4" y="16" width="3" height="2" fill={sleeveFill} />
          <rect x="2" y="16" width="2" height="2" fill="#F7D9C2" />
        </>
      ) : (
        <>
          <rect x="5" y="16" width="2" height="4" fill={sleeveFill} />
          {colors.cuff && <rect x="5" y="19" width="2" height="1" fill={colors.cuff} />}
          <rect x="5" y="20" width="2" height="1" fill="#F7D9C2" />
        </>
      )}

      {/* Right arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="17" y="13" width="2" height="4" fill={sleeveFill} />
          <rect x="17" y="12" width="2" height="1" fill="#F7D9C2" />
        </>
      ) : (
        <>
          <rect x="17" y="16" width="2" height="4" fill={sleeveFill} />
          {colors.cuff && <rect x="17" y="19" width="2" height="1" fill={colors.cuff} />}
          <rect x="17" y="20" width="2" height="1" fill="#F7D9C2" />
        </>
      )}

      {/* Trousers */}
      {(() => {
        const legColor =
          outfit === 'cozy'
            ? '#3B3432'
            : outfit === 'flowers'
              ? '#B39879'
              : outfit === 'starlight'
                ? '#191D2B'
                : outfit === 'sailor'
                  ? '#C2AE92'
                  : outfit === 'hanfu'
                    ? '#293C59'
                    : outfit === 'pajamas'
                      ? '#84AED1'
                      : outfit === 'street'
                        ? '#395273'
                        : '#2B2D34'
        return (
          <>
            <rect
              x={carriedKick && stepFrame === 1 ? 7 : shiftL ? 7 : 8}
              y="24"
              width="3"
              height="2"
              fill={legColor}
            />
            <rect
              x={carriedKick && stepFrame === 0 ? 14 : shiftR ? 14 : 13}
              y="24"
              width="3"
              height="2"
              fill={legColor}
            />
          </>
        )
      })()}

      {/* Sneakers / Boots */}
      <rect
        x={carriedKick && stepFrame === 1 ? 6 : shiftL ? 7 : 8}
        y={carriedKick && stepFrame === 1 ? 25 : 26}
        width="3"
        height="2"
        fill={colors.shoe}
      />
      <rect
        x={carriedKick && stepFrame === 0 ? 14 : shiftR ? 14 : 13}
        y={carriedKick && stepFrame === 0 ? 25 : 26}
        width="3"
        height="2"
        fill={colors.shoe}
      />
    </svg>
  )
}
