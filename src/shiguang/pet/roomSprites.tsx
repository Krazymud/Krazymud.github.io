/** Bespoke hand-crafted crisp pixel-art SVGs for all 18 Pixel Room collectibles. */

export function RoomItemSprite({
  id,
  isNight = false,
  className = '',
}: {
  id: string
  isNight?: boolean
  className?: string
}) {
  switch (id) {
    case 'window':
      return (
        <svg viewBox="0 0 28 24" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Sky view */}
          <rect x="3" y="2" width="22" height="19" fill={isNight ? '#19223B' : '#BDE0F2'} />
          <rect x="3" y="13" width="22" height="8" fill={isNight ? '#263458' : '#FCE2BE'} />
          {/* Moon / Sun & Stars or Clouds */}
          {isNight ? (
            <>
              <rect x="17" y="5" width="4" height="4" fill="#FBE6A2" />
              <rect x="19" y="5" width="2" height="2" fill="#19223B" />
              <rect x="7" y="5" width="1" height="1" fill="#FFFDF9" />
              <rect x="12" y="7" width="1" height="1" fill="#FFFDF9" />
              <rect x="21" y="11" width="1" height="1" fill="#FFFDF9" />
            </>
          ) : (
            <>
              <rect x="17" y="5" width="4" height="4" fill="#FFF6CF" />
              <rect x="6" y="7" width="5" height="2" fill="#FFFDF9" fillOpacity="0.9" />
              <rect x="7" y="6" width="3" height="1" fill="#FFFDF9" fillOpacity="0.9" />
            </>
          )}
          {/* Subtle curtains */}
          <rect x="3" y="2" width="3" height="19" fill={isNight ? '#75534D' : '#F6EADF'} />
          <rect x="22" y="2" width="3" height="19" fill={isNight ? '#75534D' : '#F6EADF'} />
          {/* Wooden frame & mullions */}
          <rect x="2" y="1" width="24" height="1" fill="#7D5B4B" />
          <rect x="2" y="21" width="24" height="2" fill="#6E4E40" />
          <rect x="2" y="2" width="1" height="19" fill="#7D5B4B" />
          <rect x="25" y="2" width="1" height="19" fill="#7D5B4B" />
          <rect x="13" y="2" width="2" height="19" fill="#8C6856" />
          <rect x="3" y="11" width="22" height="2" fill="#8C6856" />
        </svg>
      )

    case 'rug':
      return (
        <svg viewBox="0 0 48 14" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Fringes left & right */}
          <rect x="0" y="3" width="2" height="1" fill="#E3D2BE" />
          <rect x="0" y="6" width="2" height="1" fill="#E3D2BE" />
          <rect x="0" y="9" width="2" height="1" fill="#E3D2BE" />
          <rect x="46" y="3" width="2" height="1" fill="#E3D2BE" />
          <rect x="46" y="6" width="2" height="1" fill="#E3D2BE" />
          <rect x="46" y="9" width="2" height="1" fill="#E3D2BE" />
          {/* Woven rug base */}
          <rect x="2" y="2" width="44" height="10" fill="#F4E9DA" />
          <rect x="4" y="3" width="40" height="8" fill="#FAF4EA" />
          <rect x="6" y="4" width="36" height="1" fill="#D49E72" fillOpacity="0.65" />
          <rect x="6" y="9" width="36" height="1" fill="#D49E72" fillOpacity="0.65" />
          <rect x="10" y="6" width="4" height="2" fill="#E39789" fillOpacity="0.55" />
          <rect x="22" y="6" width="4" height="2" fill="#82B394" fillOpacity="0.5" />
          <rect x="34" y="6" width="4" height="2" fill="#E39789" fillOpacity="0.55" />
        </svg>
      )

    case 'sofa':
      return (
        <svg viewBox="0 0 36 20" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Backrest */}
          <rect x="3" y="3" width="30" height="8" fill="#EFE3D3" />
          <rect x="4" y="4" width="28" height="2" fill="#FAF3E8" />
          {/* Throw pillows */}
          <rect x="7" y="6" width="5" height="5" fill="#DF8B7D" />
          <rect x="8" y="7" width="3" height="2" fill="#F2B1A4" />
          <rect x="24" y="6" width="5" height="5" fill="#82B394" />
          <rect x="25" y="7" width="3" height="2" fill="#A8CEB7" />
          {/* Seat cushions */}
          <rect x="4" y="11" width="28" height="4" fill="#F8EFE2" />
          <rect x="17" y="11" width="2" height="4" fill="#D9C5B0" />
          {/* Armrests */}
          <rect x="1" y="7" width="4" height="9" fill="#E5D3BE" />
          <rect x="31" y="7" width="4" height="9" fill="#E5D3BE" />
          {/* Wooden base & legs */}
          <rect x="2" y="15" width="32" height="2" fill="#8A634E" />
          <rect x="4" y="17" width="3" height="2" fill="#634535" />
          <rect x="29" y="17" width="3" height="2" fill="#634535" />
        </svg>
      )

    case 'lamp':
      return (
        <svg viewBox="0 0 14 26" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Warm halo glow */}
          <rect x="1" y="2" width="12" height="10" fill="#F6D59B" fillOpacity="0.28" />
          {/* Pleated fabric shade */}
          <rect x="4" y="2" width="6" height="1" fill="#E2B278" />
          <rect x="3" y="3" width="8" height="5" fill="#F8E1B4" />
          <rect x="5" y="3" width="1" height="5" fill="#E8C78E" />
          <rect x="8" y="3" width="1" height="5" fill="#E8C78E" />
          <rect x="3" y="8" width="8" height="1" fill="#FFF8E2" />
          {/* Brass stem & wood base */}
          <rect x="6" y="9" width="2" height="14" fill="#B88E56" />
          <rect x="4" y="23" width="6" height="2" fill="#7D5B4B" />
          <rect x="3" y="25" width="8" height="1" fill="#593F33" />
        </svg>
      )

    case 'bookshelf':
      return (
        <svg viewBox="0 0 20 26" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          <rect x="1" y="1" width="18" height="24" fill="#8D6853" />
          <rect x="2" y="2" width="16" height="6" fill="#593F33" />
          <rect x="2" y="9" width="16" height="6" fill="#593F33" />
          <rect x="2" y="16" width="16" height="6" fill="#593F33" />
          {/* Top shelf books & tiny potted succulent */}
          <rect x="3" y="3" width="2" height="5" fill="#E38474" />
          <rect x="5" y="4" width="2" height="4" fill="#E2B278" />
          <rect x="7" y="3" width="3" height="5" fill="#F4ECE4" />
          <rect x="13" y="4" width="3" height="3" fill="#82B394" />
          <rect x="13" y="7" width="3" height="1" fill="#C9975B" />
          {/* Middle shelf envelopes & books */}
          <rect x="3" y="11" width="4" height="3" fill="#FFFDF9" />
          <rect x="4" y="12" width="2" height="1" fill="#C8685A" />
          <rect x="9" y="10" width="2" height="5" fill="#82B394" />
          <rect x="11" y="11" width="3" height="4" fill="#C8685A" />
          <rect x="15" y="10" width="2" height="5" fill="#E2B278" />
          {/* Bottom shelf boxes */}
          <rect x="3" y="18" width="6" height="4" fill="#E2B278" />
          <rect x="11" y="17" width="6" height="5" fill="#9FA8B8" />
          {/* Feet */}
          <rect x="2" y="25" width="3" height="1" fill="#473228" />
          <rect x="15" y="25" width="3" height="1" fill="#473228" />
        </svg>
      )

    case 'cat':
      return (
        <svg viewBox="0 0 16 14" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Cozy cushion */}
          <rect x="1" y="10" width="14" height="3" fill="#C8685A" />
          <rect x="2" y="10" width="12" height="1" fill="#DF8B7D" />
          {/* Curled orange tabby body */}
          <rect x="4" y="6" width="9" height="4" fill="#E89D5A" />
          <rect x="6" y="6" width="2" height="2" fill="#C97834" />
          <rect x="10" y="7" width="2" height="1" fill="#C97834" />
          {/* Ears & head */}
          <rect x="3" y="3" width="1" height="2" fill="#E89D5A" />
          <rect x="7" y="3" width="1" height="2" fill="#E89D5A" />
          <rect x="3" y="4" width="5" height="4" fill="#F2B172" />
          {/* Closed sleeping eyes + pink nose */}
          <rect x="4" y="6" width="1" height="1" fill="#4A2D1F" />
          <rect x="6" y="6" width="1" height="1" fill="#4A2D1F" />
          <rect x="5" y="7" width="1" height="1" fill="#E38474" />
          {/* Tail */}
          <rect x="12" y="7" width="3" height="2" fill="#E89D5A" />
          <rect x="14" y="6" width="1" height="2" fill="#FFFDF9" />
        </svg>
      )

    case 'qna-jar':
      return (
        <svg viewBox="0 0 12 14" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Cork stopper */}
          <rect x="4" y="1" width="4" height="2" fill="#A67C52" />
          {/* Glass rim & body */}
          <rect x="3" y="3" width="6" height="1" fill="#DCECF2" />
          <rect x="2" y="4" width="8" height="8" fill="#E6F4F7" fillOpacity="0.6" />
          <rect x="2" y="4" width="1" height="8" fill="#FFFFFF" fillOpacity="0.7" />
          <rect x="9" y="4" width="1" height="8" fill="#B5D4DE" fillOpacity="0.65" />
          {/* Tiny glowing paper stars inside */}
          <rect x="4" y="6" width="2" height="2" fill="#FBE6A2" />
          <rect x="6" y="8" width="2" height="2" fill="#E38474" />
          <rect x="4" y="9" width="2" height="2" fill="#E2B278" />
          <rect x="3" y="12" width="6" height="1" fill="#B5D4DE" />
        </svg>
      )

    case 'plant':
      return (
        <svg viewBox="0 0 16 20" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Lush Monstera / botanical leaves */}
          <rect x="6" y="1" width="4" height="4" fill="#5A8A6C" />
          <rect x="7" y="2" width="2" height="2" fill="#7FB592" />
          <rect x="2" y="3" width="4" height="4" fill="#4B785B" />
          <rect x="10" y="4" width="4" height="4" fill="#638B72" />
          <rect x="3" y="7" width="4" height="3" fill="#6E9E7F" />
          <rect x="9" y="8" width="4" height="3" fill="#527F62" />
          {/* Stems */}
          <rect x="7" y="5" width="2" height="7" fill="#466952" />
          <rect x="5" y="7" width="2" height="5" fill="#466952" />
          <rect x="9" y="8" width="2" height="4" fill="#466952" />
          {/* Terracotta pot */}
          <rect x="4" y="12" width="8" height="2" fill="#D47B6A" />
          <rect x="5" y="14" width="6" height="5" fill="#C06454" />
          <rect x="6" y="15" width="2" height="3" fill="#DE8C7C" />
        </svg>
      )

    case 'tea-table':
      return (
        <svg viewBox="0 0 20 16" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Teapot & 2 cups */}
          <rect x="5" y="2" width="4" height="3" fill="#FAF4EA" />
          <rect x="6" y="1" width="2" height="1" fill="#C9975B" />
          <rect x="12" y="3" width="2" height="2" fill="#F2B1A4" />
          <rect x="15" y="3" width="2" height="2" fill="#8EB8D9" />
          {/* Round wood table top */}
          <rect x="2" y="5" width="16" height="3" fill="#A67A5B" />
          <rect x="3" y="5" width="14" height="1" fill="#C49979" />
          {/* Legs */}
          <rect x="5" y="8" width="2" height="7" fill="#7D5942" />
          <rect x="13" y="8" width="2" height="7" fill="#7D5942" />
          <rect x="6" y="11" width="8" height="1" fill="#694A36" />
        </svg>
      )

    case 'gramophone':
      return (
        <svg viewBox="0 0 20 22" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Musical note floating */}
          <rect x="15" y="1" width="2" height="1" fill="#E2B278" />
          <rect x="15" y="2" width="1" height="2" fill="#E2B278" />
          {/* Flared brass horn */}
          <rect x="7" y="1" width="6" height="2" fill="#F0C77A" />
          <rect x="5" y="2" width="4" height="4" fill="#D4A253" />
          <rect x="6" y="3" width="3" height="2" fill="#FFF3C8" />
          <rect x="4" y="6" width="3" height="3" fill="#B5833B" />
          <rect x="6" y="8" width="3" height="3" fill="#9E6E2D" />
          {/* Tonearm */}
          <rect x="9" y="10" width="5" height="1" fill="#D4A253" />
          {/* Spinning vinyl record */}
          <rect x="5" y="11" width="10" height="2" fill="#1F1D21" />
          <rect x="9" y="11" width="2" height="1" fill="#C8685A" />
          {/* Mahogany speaker cabinet */}
          <rect x="3" y="13" width="14" height="7" fill="#6E4735" />
          <rect x="4" y="14" width="12" height="1" fill="#8C5D47" />
          <rect x="6" y="16" width="8" height="3" fill="#472D21" />
          <rect x="8" y="17" width="4" height="1" fill="#C9975B" />
          {/* Legs */}
          <rect x="4" y="20" width="2" height="2" fill="#472D21" />
          <rect x="14" y="20" width="2" height="2" fill="#472D21" />
        </svg>
      )

    case 'fairy-lights':
      return (
        <svg viewBox="0 0 44 10" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Draped cord */}
          <rect x="0" y="1" width="6" height="1" fill="#5E4D44" />
          <rect x="6" y="2" width="10" height="1" fill="#5E4D44" />
          <rect x="16" y="3" width="12" height="1" fill="#5E4D44" />
          <rect x="28" y="2" width="10" height="1" fill="#5E4D44" />
          <rect x="38" y="1" width="6" height="1" fill="#5E4D44" />
          {/* Warm glowing bulbs */}
          {[4, 11, 18, 25, 32, 39].map((x, idx) => {
            const y = idx === 2 || idx === 3 ? 4 : idx === 1 || idx === 4 ? 3 : 2
            return (
              <g key={x}>
                <rect x={x - 1} y={y} width="4" height="4" fill="#FBE59E" fillOpacity="0.32" />
                <rect x={x} y={y + 1} width="2" height="2" fill="#FFF6CE" />
              </g>
            )
          })}
        </svg>
      )

    case 'gallery-wall':
      return (
        <svg viewBox="0 0 26 16" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Frame 1 */}
          <rect x="1" y="2" width="7" height="9" fill="#8C6856" />
          <rect x="2" y="3" width="5" height="7" fill="#FFFDF9" />
          <rect x="3" y="4" width="3" height="4" fill="#E38474" />
          {/* Frame 2 (landscape centerpiece) */}
          <rect x="9" y="1" width="9" height="8" fill="#8C6856" />
          <rect x="10" y="2" width="7" height="6" fill="#FFFDF9" />
          <rect x="11" y="3" width="5" height="2" fill="#BDE0F2" />
          <rect x="11" y="5" width="5" height="2" fill="#82B394" />
          {/* Frame 3 */}
          <rect x="19" y="4" width="6" height="8" fill="#8C6856" />
          <rect x="20" y="5" width="4" height="6" fill="#FFFDF9" />
          <rect x="21" y="6" width="2" height="3" fill="#E2B278" />
          {/* Heart pin */}
          <rect x="12" y="11" width="3" height="2" fill="#C8685A" />
        </svg>
      )

    case 'vinyl-tape':
      return (
        <svg viewBox="0 0 18 15" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Handle & deck */}
          <rect x="5" y="1" width="8" height="1" fill="#5C4D46" />
          <rect x="5" y="2" width="1" height="2" fill="#5C4D46" />
          <rect x="12" y="2" width="1" height="2" fill="#5C4D46" />
          <rect x="2" y="4" width="14" height="9" fill="#C89F74" />
          <rect x="3" y="5" width="12" height="4" fill="#3B312D" />
          {/* Twin cassette spools */}
          <rect x="5" y="6" width="2" height="2" fill="#FFFDF9" />
          <rect x="11" y="6" width="2" height="2" fill="#FFFDF9" />
          <rect x="8" y="6" width="2" height="2" fill="#E38474" />
          {/* Speaker grille & buttons */}
          <rect x="4" y="10" width="6" height="2" fill="#634535" />
          <rect x="11" y="10" width="1" height="1" fill="#C8685A" />
          <rect x="13" y="10" width="1" height="1" fill="#82B394" />
        </svg>
      )

    case 'clock':
      return (
        <svg viewBox="0 0 14 18" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          <rect x="3" y="1" width="8" height="10" fill="#7D5942" />
          <rect x="4" y="2" width="6" height="7" fill="#FAF2E6" />
          {/* Hands */}
          <rect x="7" y="3" width="1" height="3" fill="#2A211C" />
          <rect x="7" y="5" width="2" height="1" fill="#C8685A" />
          {/* Pendulum window */}
          <rect x="5" y="11" width="4" height="6" fill="#634535" />
          <rect x="6" y="11" width="2" height="4" fill="#3B2820" />
          <rect x="6" y="14" width="2" height="2" fill="#E2B278" />
        </svg>
      )

    case 'globe':
      return (
        <svg viewBox="0 0 16 18" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Brass meridian ring */}
          <rect x="4" y="1" width="8" height="1" fill="#C9975B" />
          <rect x="12" y="2" width="1" height="9" fill="#C9975B" />
          {/* Ocean sphere */}
          <rect x="4" y="2" width="7" height="8" fill="#5D99BA" />
          <rect x="3" y="3" width="9" height="6" fill="#6EA9C9" />
          {/* Green continents */}
          <rect x="4" y="3" width="3" height="2" fill="#7FB58E" />
          <rect x="8" y="4" width="3" height="3" fill="#7FB58E" />
          <rect x="5" y="6" width="2" height="2" fill="#8FC49D" />
          {/* Red travel pin */}
          <rect x="9" y="5" width="1" height="1" fill="#E35A4F" />
          {/* Stand */}
          <rect x="7" y="10" width="2" height="5" fill="#9E6E2D" />
          <rect x="4" y="15" width="8" height="2" fill="#6E4E40" />
        </svg>
      )

    case 'projector':
      return (
        <svg viewBox="0 0 20 14" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Twin film reels */}
          <rect x="4" y="1" width="4" height="4" fill="#463C37" />
          <rect x="5" y="2" width="2" height="2" fill="#E2B278" />
          <rect x="9" y="2" width="4" height="4" fill="#463C37" />
          <rect x="10" y="3" width="2" height="2" fill="#E2B278" />
          {/* Projector body & lens */}
          <rect x="3" y="6" width="10" height="5" fill="#66584E" />
          <rect x="13" y="7" width="2" height="3" fill="#2A211C" />
          {/* Warm glowing light cone */}
          <rect x="15" y="7" width="3" height="3" fill="#FFF3C8" fillOpacity="0.7" />
          <rect x="18" y="6" width="2" height="5" fill="#FFF3C8" fillOpacity="0.4" />
          <rect x="4" y="11" width="2" height="2" fill="#463C37" />
          <rect x="10" y="11" width="2" height="2" fill="#463C37" />
        </svg>
      )

    case 'fireplace':
      return (
        <svg viewBox="0 0 24 22" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Mantelpiece */}
          <rect x="1" y="2" width="22" height="3" fill="#8A634E" />
          <rect x="3" y="0" width="3" height="2" fill="#FFFDF9" />
          <rect x="4" y="1" width="1" height="1" fill="#E2B278" />
          <rect x="17" y="0" width="4" height="2" fill="#6E9E7F" />
          {/* Brick hearth */}
          <rect x="2" y="5" width="20" height="15" fill="#A85C4D" />
          <rect x="3" y="6" width="3" height="2" fill="#C47464" />
          <rect x="17" y="8" width="4" height="2" fill="#C47464" />
          <rect x="3" y="11" width="4" height="2" fill="#8C483B" />
          {/* Firebox & glowing fire */}
          <rect x="7" y="9" width="10" height="10" fill="#2A1D1B" />
          <rect x="8" y="16" width="8" height="2" fill="#593F33" />
          <g className="sg-flame-flicker">
            <rect x="10" y="11" width="4" height="5" fill="#E86E3C" />
            <rect x="11" y="10" width="2" height="5" fill="#F6B856" />
            <rect x="11" y="13" width="2" height="3" fill="#FFF4C2" />
          </g>
          {/* Hearth base */}
          <rect x="1" y="19" width="22" height="2" fill="#6E4E40" />
        </svg>
      )

    case 'telescope':
      return (
        <svg viewBox="0 0 18 20" shapeRendering="crispEdges" aria-hidden="true" className={className}>
          {/* Brass spyglass tube angled to stars */}
          <rect x="2" y="4" width="4" height="2" fill="#2A211C" />
          <rect x="5" y="3" width="5" height="3" fill="#C9975B" />
          <rect x="9" y="2" width="5" height="3" fill="#E2B278" />
          <rect x="13" y="2" width="2" height="3" fill="#8EB8D9" />
          {/* Tiny star shimmer */}
          <rect x="16" y="0" width="1" height="2" fill="#FFF3C8" />
          {/* Tripod */}
          <rect x="8" y="6" width="2" height="4" fill="#634535" />
          <rect x="6" y="10" width="2" height="9" fill="#7D5942" />
          <rect x="10" y="10" width="2" height="9" fill="#7D5942" />
          <rect x="8" y="10" width="2" height="7" fill="#593F33" />
        </svg>
      )

    default:
      return null
  }
}
