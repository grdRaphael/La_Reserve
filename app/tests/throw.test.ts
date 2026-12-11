import { describe, expect, it } from 'vitest'
import { cardSize, isLightColor } from '../src/lib/cardColor'
import { cardPose, gridCardSize, gridPose, gridRows, slotOf } from '../src/lib/handLayout'
import { loupeOffset } from '../src/lib/loupe'
import { DEFAULT_SPOTS, freeSpot, isThrow, landing, toPercent, velocityOf } from '../src/lib/throw'

const photo = { left: 0, top: 100, width: 400, height: 300 }

describe('lancer une carte sur la photo (ticket n°30)', () => {
  it('une pichenette vers le haut ou un geste assez long est un lancer', () => {
    expect(isThrow(10, { x: 0, y: -0.6 })).toBe(true)
    expect(isThrow(80, { x: 0, y: 0 })).toBe(true)
    expect(isThrow(10, { x: 0.8, y: 0.1 })).toBe(false)
  })

  it('la carte atterrit sur la photo, jamais à côté', () => {
    const point = landing({ x: 200, y: 600 }, { x: 0, y: -1 }, photo)
    expect(point.x).toBe(50)
    expect(point.y).toBeGreaterThanOrEqual(12)
    expect(point.y).toBeLessThanOrEqual(88)
    expect(landing({ x: 380, y: 450 }, { x: 3, y: -3 }, photo).x).toBe(88)
  })

  it("un point de l'écran devient une position en % sur la photo", () => {
    expect(toPercent({ x: 100, y: 250 }, photo)).toEqual({ x: 25, y: 50 })
    expect(toPercent({ x: -50, y: 0 }, photo)).toEqual({ x: 12, y: 12 })
  })

  it('mesure la vitesse sur les derniers instants du geste', () => {
    const samples = [
      { x: 0, y: 500, t: 0 },
      { x: 0, y: 490, t: 200 },
      { x: 0, y: 450, t: 240 },
      { x: 0, y: 400, t: 260 },
    ]
    expect(velocityOf(samples).y).toBeCloseTo(-1.5)
    expect(velocityOf([])).toEqual({ x: 0, y: 0 })
  })
})

describe('place libre pour un autocollant posé d’un tap', () => {
  it('prend la place la plus éloignée de ceux déjà posés', () => {
    expect(freeSpot([])).toEqual(DEFAULT_SPOTS[0])
    const spot = freeSpot([{ x: 60, y: 70 }])
    expect(Math.hypot(spot.x - 60, spot.y - 70)).toBeGreaterThan(40)
  })
})

describe('cartes de la main', () => {
  it('écrit le nom en foncé sur une carte claire', () => {
    expect(isLightColor('#F5F5F5')).toBe(true)
    expect(isLightColor('#F4D35E')).toBe(true)
    expect(isLightColor('#6B4F3A')).toBe(false)
    expect(isLightColor('pas une couleur')).toBe(false)
  })
})

describe('loupe (appui long)', () => {
  it('montre le coin de la photo vers lequel le doigt se trouve', () => {
    const view = { width: 400, height: 800 }
    const image = { width: 1000, height: 1500 }
    expect(loupeOffset({ x: 0, y: 0 }, view, image)).toEqual({ x: -0, y: -0 })
    expect(loupeOffset({ x: 400, y: 800 }, view, image)).toEqual({ x: -600, y: -700 })
    expect(loupeOffset({ x: 900, y: 400 }, view, image).x).toBe(-600)
  })

  it('centre en hauteur une photo plus basse que l’écran', () => {
    expect(loupeOffset({ x: 0, y: 0 }, { width: 400, height: 800 }, { width: 1000, height: 600 }).y).toBe(100)
  })
})

describe('taille des cartes de la main (retour du 04/12)', () => {
  it('occupe toute la largeur sans dépasser 132 px par carte', () => {
    const phone = cardSize(343, 5)
    expect(phone.width + 4 * phone.spacing).toBeLessThanOrEqual(343)
    expect(phone.width + 4 * phone.spacing).toBeGreaterThan(330)
    expect(cardSize(1000, 5).width).toBe(132)
    expect(phone.height).toBe(Math.round(phone.width * 1.5))
  })

  it('donne des cartes plus grandes qu’avant sur un iPhone (retour du 07/12)', () => {
    expect(cardSize(366, 5).height).toBeGreaterThan(150)
  })
})

describe('place des cartes dans la main (retour du 07/12)', () => {
  it('met la plus probable au milieu, puis à droite, à gauche, et ainsi de suite', () => {
    expect([0, 1, 2, 3, 4].map((rank) => slotOf(rank, 5))).toEqual([2, 3, 1, 4, 0])
    expect([0, 1, 2].map((rank) => slotOf(rank, 3))).toEqual([1, 2, 0])
    expect(slotOf(0, 1)).toBe(0)
  })

  it('sort la carte du milieu un peu plus haut que les autres', () => {
    expect(cardPose(2, 5, 60).y).toBeLessThan(cardPose(1, 5, 60).y)
    expect(cardPose(2, 5, 60).x).toBe(0)
  })
})

describe('cartes en grille sur ordinateur (ticket n°31)', () => {
  it('range les cartes deux par deux, dans l’ordre du clavier', () => {
    const size = { width: 100, height: 150 }
    // 5 cartes : 3 rangées ; la 1 en haut à gauche, la 5 seule et centrée en bas.
    expect(gridRows(5)).toBe(3)
    expect(gridPose(0, 5, size)).toEqual({ x: -57, y: -328, rotation: 0 })
    expect(gridPose(1, 5, size)).toEqual({ x: 57, y: -328, rotation: 0 })
    expect(gridPose(4, 5, size)).toEqual({ x: 0, y: 0, rotation: 0 })
  })

  it('tient dans la colonne, en largeur comme en hauteur', () => {
    const wide = gridCardSize(300, 2000, 5, 132, 1.5)
    expect(wide.width).toBe(132)
    const short = gridCardSize(300, 500, 5, 132, 1.5)
    expect(3 * short.height + 2 * 14).toBeLessThanOrEqual(500)
  })
})
