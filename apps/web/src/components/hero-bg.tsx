// The home's backdrop: a real Albion zone map laid flat in perspective (turned 45° like the game
// camera) with a fight playing on it (./battlefield). Decorative only.

import { Battlefield } from './battlefield'

export function HeroBackdrop({ cluster }: { cluster: string | null }) {
  return (
    <div className="hero-bg" aria-hidden="true">
      <Battlefield cluster={cluster} />
    </div>
  )
}
