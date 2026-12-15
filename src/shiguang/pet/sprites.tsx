export type PetOutfit = 'default' | 'cozy' | 'flowers' | 'starlight'
export type PetExpression = 'open' | 'blink' | 'happy' | 'sleep' | 'wide'
export type PetPose = 'stand' | 'walk' | 'hug' | 'flower' | 'drink' | 'celebrate' | 'carried' | 'sleep'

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
      {/* Petals */}
      <rect x="3" y="0" width="3" height="1" fill="#E38474" />
      <rect x="2" y="1" width="5" height="3" fill="#C8685A" />
      <rect x="3" y="1" width="2" height="1" fill="#F2B1A4" />
      <rect x="4" y="2" width="1" height="1" fill="#E2B278" />
      <rect x="3" y="4" width="3" height="1" fill="#A6483C" />
      {/* Stem & leaves */}
      <rect x="4" y="5" width="1" height="5" fill="#5A8368" />
      <rect x="2" y="6" width="2" height="1" fill="#6E9A7D" />
      <rect x="5" y="7" width="2" height="1" fill="#6E9A7D" />
      <rect x="4" y="10" width="1" height="1" fill="#466952" />
    </svg>
  )
}

/** Crisp 8×10 pixel steaming warm cup prop. */
export function PixelCup({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 10" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      {/* Gentle steam */}
      <rect x="2" y="0" width="1" height="2" fill="#FFFDF9" fillOpacity="0.7" />
      <rect x="5" y="1" width="1" height="2" fill="#FFFDF9" fillOpacity="0.55" />
      {/* Cup rim & body */}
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
  if (expression === 'wide') {
    return (
      <>
        <rect x="8" y="9" width="2" height="2" fill="#1E1715" />
        <rect x="8" y="9" width="1" height="1" fill="#FFFDF9" />
        <rect x="14" y="9" width="2" height="2" fill="#1E1715" />
        <rect x="14" y="9" width="1" height="1" fill="#FFFDF9" />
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

/**
 * Bespoke 24×28 Girl pixel sprite modeled on reference photo:
 * jet-black shoulder-length bob, airy wispy bangs, silver necklace on charcoal-black sweater, ivory skirt.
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

  return (
    <svg
      viewBox="0 0 24 28"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
      style={facingLeft ? { transform: 'scaleX(-1)' } : undefined}
    >
      {/* Back/shoulder-length silky black bob */}
      <rect x="7" y="2" width="10" height="1" fill="#171417" />
      <rect x="5" y="3" width="14" height="2" fill="#171417" />
      <rect x="8" y="3" width="8" height="1" fill="#2C2730" />
      <rect x="4" y="5" width="16" height="9" fill="#171417" />
      <rect x="4" y="14" width="3" height="4" fill="#171417" />
      <rect x="17" y="14" width="3" height="4" fill="#171417" />
      <rect x="5" y="18" width="2" height="1" fill="#0F0D10" />
      <rect x="17" y="18" width="2" height="1" fill="#0F0D10" />

      {/* Face base + neck */}
      <rect x="7" y="5" width="10" height="8" fill="#FBE2CF" />
      <rect x="8" y="13" width="8" height="2" fill="#FBE2CF" />
      <rect x="9" y="14" width="6" height="1" fill="#ECC5AA" />
      <rect x="10" y="15" width="4" height="1" fill="#ECC5AA" />

      {/* Airy wispy bangs (skin peeks softly between strands) */}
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

      {/* Charcoal-black knit sweater + delicate silver necklace */}
      <rect x="7" y="16" width="10" height="5" fill="#1D1B1F" />
      <rect x="8" y="16" width="8" height="1" fill="#2C2830" />
      {/* Silver chain pixels */}
      <rect x="10" y="16" width="1" height="1" fill="#CFC7BE" />
      <rect x="13" y="16" width="1" height="1" fill="#CFC7BE" />
      <rect x="11" y="17" width="2" height="1" fill="#EFE8DF" />

      {/* Outfit accessory overlays */}
      {outfit === 'cozy' && (
        <>
          {/* Knitted terracotta scarf + cream trim */}
          <rect x="8" y="15" width="8" height="2" fill="#C8685A" />
          <rect x="9" y="15" width="2" height="1" fill="#E29587" />
          <rect x="13" y="17" width="2" height="2" fill="#B55447" />
          {/* Warm cream earmuffs */}
          <rect x="4" y="7" width="2" height="3" fill="#FFFDF9" />
          <rect x="18" y="7" width="2" height="3" fill="#FFFDF9" />
        </>
      )}
      {outfit === 'flowers' && (
        <>
          {/* Cream/rose flower hairclip */}
          <rect x="15" y="4" width="2" height="2" fill="#FFFDF9" />
          <rect x="16" y="4" width="1" height="1" fill="#C8685A" />
          <rect x="17" y="5" width="1" height="1" fill="#E38474" />
        </>
      )}
      {outfit === 'starlight' && (
        <>
          {/* Starlight golden hair ornament */}
          <rect x="14" y="3" width="3" height="1" fill="#E2B278" />
          <rect x="15" y="2" width="1" height="3" fill="#FFF3C8" />
        </>
      )}

      {/* Left arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="5" y="13" width="2" height="4" fill="#1D1B1F" />
          <rect x="5" y="12" width="2" height="1" fill="#FBE2CF" />
        </>
      ) : (
        <>
          <rect x="5" y="16" width="2" height="4" fill="#1D1B1F" />
          <rect x="5" y="20" width="2" height="1" fill="#FBE2CF" />
        </>
      )}

      {/* Right arm (adapts to hug, celebrate, drink) */}
      {pose === 'celebrate' ? (
        <>
          <rect x="17" y="13" width="2" height="4" fill="#1D1B1F" />
          <rect x="17" y="12" width="2" height="1" fill="#FBE2CF" />
        </>
      ) : pose === 'hug' || pose === 'drink' ? (
        <>
          <rect x="17" y="16" width="3" height="2" fill="#1D1B1F" />
          <rect x="19" y="16" width="2" height="2" fill="#FBE2CF" />
        </>
      ) : (
        <>
          <rect x="17" y="16" width="2" height="4" fill="#1D1B1F" />
          <rect x="17" y="20" width="2" height="1" fill="#FBE2CF" />
        </>
      )}

      {/* Ivory pleated skirt */}
      <rect x="6" y="21" width="12" height="3" fill="#EAE1D5" />
      <rect x="8" y="21" width="1" height="3" fill="#D4C5B4" />
      <rect x="12" y="21" width="1" height="3" fill="#D4C5B4" />
      <rect x="15" y="21" width="1" height="3" fill="#D4C5B4" />

      {/* Legs & dark Mary-Jane shoes */}
      <rect x={carriedKick && stepFrame === 1 ? 7 : shiftL ? 7 : 8} y="24" width="2" height="2" fill="#FBE2CF" />
      <rect x={carriedKick && stepFrame === 0 ? 15 : shiftR ? 15 : 14} y="24" width="2" height="2" fill="#FBE2CF" />
      <rect x={carriedKick && stepFrame === 1 ? 6 : shiftL ? 7 : 8} y={carriedKick && stepFrame === 1 ? 25 : 26} width="3" height="2" fill="#2A211C" />
      <rect x={carriedKick && stepFrame === 0 ? 15 : shiftR ? 14 : 14} y={carriedKick && stepFrame === 0 ? 25 : 26} width="3" height="2" fill="#2A211C" />
    </svg>
  )
}

/**
 * Bespoke 24×28 Boy pixel sprite modeled on reference photo:
 * fluffy dark charcoal hair + wispy straight fringe + distinct eyebrows +
 * deep slate-navy collared polo sweatshirt with 2 vertical placket buttons.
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

      {/* Wispy straight fringe across forehead */}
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

      {/* Deep slate-navy collared polo sweatshirt */}
      <rect x="7" y="16" width="10" height="6" fill="#2D3A4F" />
      {/* Structured collar flaps */}
      <rect x="8" y="15" width="3" height="2" fill="#3D4E69" />
      <rect x="13" y="15" width="3" height="2" fill="#3D4E69" />
      {/* Center placket fold & 2 dark buttons */}
      <rect x="11" y="17" width="2" height="4" fill="#1E2839" />
      <rect x="11" y="18" width="1" height="1" fill="#111722" />
      <rect x="11" y="20" width="1" height="1" fill="#111722" />

      {/* Outfit accessory overlays */}
      {outfit === 'cozy' && (
        <>
          {/* Warm champagne-gold knitted scarf */}
          <rect x="8" y="15" width="8" height="2" fill="#C9975B" />
          <rect x="9" y="17" width="2" height="2" fill="#B58246" />
          {/* Cozy slate knit beanie */}
          <rect x="6" y="1" width="12" height="2" fill="#463C37" />
          <rect x="5" y="3" width="14" height="2" fill="#63554E" />
        </>
      )}
      {outfit === 'flowers' && (
        <>
          {/* Little golden blossom lapel pin */}
          <rect x="14" y="18" width="2" height="2" fill="#E2B278" />
          <rect x="14" y="20" width="1" height="1" fill="#638B72" />
        </>
      )}
      {outfit === 'starlight' && (
        <>
          {/* Starlight lapel sparkle */}
          <rect x="14" y="18" width="2" height="1" fill="#FFF3C8" />
          <rect x="15" y="17" width="1" height="3" fill="#E2B278" />
        </>
      )}

      {/* Left arm (extending for hug, flower, or drink) */}
      {pose === 'celebrate' ? (
        <>
          <rect x="5" y="13" width="2" height="4" fill="#2D3A4F" />
          <rect x="5" y="12" width="2" height="1" fill="#F7D9C2" />
        </>
      ) : pose === 'hug' || pose === 'flower' || pose === 'drink' ? (
        <>
          <rect x="4" y="16" width="3" height="2" fill="#2D3A4F" />
          <rect x="2" y="16" width="2" height="2" fill="#F7D9C2" />
        </>
      ) : (
        <>
          <rect x="5" y="16" width="2" height="4" fill="#2D3A4F" />
          <rect x="5" y="20" width="2" height="1" fill="#F7D9C2" />
        </>
      )}

      {/* Right arm */}
      {pose === 'celebrate' ? (
        <>
          <rect x="17" y="13" width="2" height="4" fill="#2D3A4F" />
          <rect x="17" y="12" width="2" height="1" fill="#F7D9C2" />
        </>
      ) : (
        <>
          <rect x="17" y="16" width="2" height="4" fill="#2D3A4F" />
          <rect x="17" y="20" width="2" height="1" fill="#F7D9C2" />
        </>
      )}

      {/* Dark slate trousers & sneakers */}
      <rect x="7" y="22" width="10" height="2" fill="#2B2D34" />
      <rect x={carriedKick && stepFrame === 1 ? 7 : shiftL ? 7 : 8} y="24" width="3" height="2" fill="#2B2D34" />
      <rect x={carriedKick && stepFrame === 0 ? 14 : shiftR ? 14 : 13} y="24" width="3" height="2" fill="#2B2D34" />
      <rect x={carriedKick && stepFrame === 1 ? 6 : shiftL ? 7 : 8} y={carriedKick && stepFrame === 1 ? 25 : 26} width="3" height="2" fill="#EAE1D5" />
      <rect x={carriedKick && stepFrame === 0 ? 14 : shiftR ? 14 : 13} y={carriedKick && stepFrame === 0 ? 25 : 26} width="3" height="2" fill="#EAE1D5" />
    </svg>
  )
}
