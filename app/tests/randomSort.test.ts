import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import type { EventsResponse, ImportPhoto, NextPhotosResponse, PhotoCard } from '../shared/api'
import { createTestApi } from './fake-cloudflare'
import { Network, type NetworkMode, Phone, type Server } from './fake-phone'

/**
 * Le tri joué au hasard : fast-check invente des centaines de suites de gestes (garder,
 * écarter, annuler, corbeille, coupures, app fermée…) et vérifie que les règles tiennent à
 * chaque fois. En cas d'échec, il réduit la suite à la plus courte qui casse, et affiche de
 * quoi la rejouer (`seed` et `path`, à passer en options de `fc.assert`).
 *
 * `npm run check` rejoue toujours les mêmes parties, pour ne jamais échouer par hasard.
 * `npm run test:random` en invente de nouvelles, en bien plus grand nombre.
 */

// Des paliers tout proches, pour qu'une courte suite de gestes en franchisse et en reperde.
vi.mock('../shared/constants', async (original) => ({
  ...(await original<typeof import('../shared/constants')>()),
  PHOTOS_PER_MILESTONE: 2,
  PHOTOS_PER_GLOBAL_MILESTONE: 3,
}))
const PER_SUBJECT = { photos: 2, tokens: 10 }
const PER_GLOBAL = { photos: 3, tokens: 25 }

const SUBJECT_IDS = ['lion', 'elephant'] as const
const PHOTO_COUNT = 12
/** Les photos 1 à 3 et 4 à 5 forment deux rafales. */
const BURSTS = [
  [1, 2, 3],
  [4, 5],
]

type Action =
  | { do: 'garder'; sujets: string[]; waouh: boolean; rafale: boolean }
  | { do: 'écarter'; rafale: boolean }
  | { do: 'annuler' }
  | { do: 'écarter depuis la galerie'; n: number }
  | { do: 'sortir de la corbeille'; n: number }
  | { do: 'réseau'; mode: NetworkMode }
  | { do: 'livrer'; n: number }
  | { do: 'réessayer' }
  | { do: 'fermer et rouvrir' }

const nth = fc.nat({ max: 11 })
const action: fc.Arbitrary<Action> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      do: fc.constant('garder' as const),
      sujets: fc.subarray([...SUBJECT_IDS]),
      waouh: fc.boolean(),
      rafale: fc.boolean(),
    }),
  },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('écarter' as const), rafale: fc.boolean() }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('annuler' as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('écarter depuis la galerie' as const), n: nth }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('sortir de la corbeille' as const), n: nth }) },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('réseau' as const),
      mode: fc.constantFrom<NetworkMode>('ok', 'coupé', 'réponse perdue', 'lent'),
    }),
  },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('livrer' as const), n: nth }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('réessayer' as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('fermer et rouvrir' as const) }) },
)

/** Ce que l'utilisatrice pense de chaque photo : la référence, volontairement toute simple. */
type Expected = { status: 'to_sort' | 'sorted' | 'rejected'; love: number | null; subjects: string[] }

const photoId = (n: number) => `photo-${String(n).padStart(2, '0')}`

function importPhoto(n: number): ImportPhoto {
  const burst = BURSTS.findIndex((numbers) => numbers.includes(n))
  // Une rafale : des photos à une seconde d'écart. Les autres sont prises à une heure d'écart.
  const takenAt =
    burst === -1
      ? `2024-10-16T${String(n).padStart(2, '0')}:00:00`
      : `2024-10-15T${String(8 + burst).padStart(2, '0')}:00:${String(n).padStart(2, '0')}`
  return {
    id: photoId(n),
    sourcePath: `2024/Lions/IMG_${n}`,
    sourceFormat: 'JPG',
    folder: 'Lions',
    takenAt,
    width: 6000,
    height: 4000,
    thumbKey: `thumb/${n}.webp`,
    displayKey: `display/${n}.webp`,
  }
}

class Game {
  readonly api = createTestApi()
  readonly network = new Network()
  readonly expected = new Map<string, Expected>()
  readonly recorded: string[] = []
  /** Les cartes des photos déjà vues, comme la galerie les donne. */
  private readonly cards = new Map<string, PhotoCard>()
  /** Photos comptées dans la partie en cours. */
  counted = 0
  phone!: Phone
  private readonly memory = new Map<string, string>()

  private readonly server: Server = {
    next: async ({ after, limit }) => {
      const query = after === undefined ? `limit=${limit}` : `limit=${limit}&after=${after}`
      const res = await this.api.request(`/api/photos/next?${query}`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as NextPhotosResponse
      for (const card of body.photos) this.cards.set(card.id, card)
      return body
    },
    events: async (events) => {
      const res = await this.api.json('POST', '/api/events', { events })
      expect(res.status).toBe(200)
      const body = (await res.json()) as EventsResponse
      expect(body.results.filter((result) => result.status === 'rejected')).toEqual([])
      return body
    },
  }

  async begin(): Promise<void> {
    await this.api.json('POST', '/api/import/catalog', {}, this.api.asImporter)
    const photos = Array.from({ length: PHOTO_COUNT }, (_, i) => importPhoto(i + 1))
    const res = await this.api.json('POST', '/api/import/photos', { photos }, this.api.asImporter)
    expect(res.status).toBe(200)
    // L'import tire l'ordre des photos au hasard : ici il doit être le même à chaque partie.
    for (const [i, photo] of photos.entries()) {
      this.api.sqlite
        .prepare('UPDATE photo SET shuffle_rank = ? WHERE id = ?')
        .run(((i * 5) % 12) + 1, photo.id)
      this.expected.set(photo.id, { status: 'to_sort', love: null, subjects: [] })
    }
    this.openApp()
    await this.network.settle()
  }

  private openApp(): void {
    this.phone = new Phone(this.memory, this.network, this.server, this.recorded)
  }

  private idsWith(status: Expected['status']): string[] {
    return [...this.expected].filter(([, photo]) => photo.status === status).map(([id]) => id)
  }

  /** Les autres photos de la rafale affichée qui restent à trier. */
  private matesOf(id: string): string[] {
    const burst = BURSTS.find((numbers) => numbers.some((n) => photoId(n) === id)) ?? []
    return burst.map(photoId).filter((mate) => mate !== id && this.expected.get(mate)?.status === 'to_sort')
  }

  private set(id: string, change: Partial<Expected>): void {
    const photo = this.expected.get(id)
    if (photo) this.expected.set(id, { ...photo, ...change })
  }

  private restore(id: string): void {
    const photo = this.expected.get(id)
    // Une photo déjà triée avant d'être écartée retrouve son classement.
    if (photo?.status === 'rejected') this.set(id, { status: photo.love === null ? 'to_sort' : 'sorted' })
  }

  async play(step: Action): Promise<void> {
    const { phone, network } = this
    const current = phone.current?.id
    switch (step.do) {
      case 'garder': {
        if (!current) break
        const mates = step.rafale ? this.matesOf(current) : []
        phone.keep(step.sujets, step.waouh, mates)
        this.set(current, { status: 'sorted', love: step.waouh ? 4 : 3, subjects: step.sujets })
        for (const mate of mates) this.set(mate, { status: 'rejected' })
        this.counted += 1
        break
      }
      case 'écarter': {
        if (!current) break
        const mates = step.rafale ? this.matesOf(current) : []
        phone.reject(mates)
        for (const id of [current, ...mates]) this.set(id, { status: 'rejected' })
        this.counted += 1
        break
      }
      case 'annuler': {
        const undone = phone.undo()
        if (!undone) break
        this.set(undone.photo.id, { status: 'to_sort', love: null, subjects: [] })
        for (const mate of undone.burstRejected ?? []) this.restore(mate)
        this.counted -= 1
        break
      }
      case 'écarter depuis la galerie': {
        const sorted = this.idsWith('sorted')
        const id = sorted[step.n % sorted.length]
        if (!id) break
        phone.rejectFromGallery(id)
        this.set(id, { status: 'rejected' })
        break
      }
      case 'sortir de la corbeille': {
        const rejected = this.idsWith('rejected')
        const id = rejected[step.n % rejected.length]
        if (!id) break
        const card = this.cards.get(id)
        if (!card) break
        // La galerie sait si la photo avait déjà été rangée avant d'être écartée.
        const alreadyFiled = this.expected.get(id)?.love !== null
        // Remise à trier, elle ne compte plus dans la partie (sauf une photo partie avec sa rafale).
        if (!alreadyFiled && phone.history.some((entry) => entry.photo.id === id)) this.counted -= 1
        phone.restoreFromTrash(card, alreadyFiled)
        this.restore(id)
        break
      }
      case 'réseau':
        if (step.mode === 'coupé') network.cut()
        else network.mode = step.mode
        // Le téléphone prévient l'app quand la connexion revient.
        if (step.mode !== 'coupé') phone.online()
        break
      case 'livrer':
        await network.deliver(step.n)
        break
      case 'réessayer':
        phone.retry()
        break
      case 'fermer et rouvrir':
        phone.kill()
        this.openApp()
        break
    }
    await network.settle()
  }

  /** Le réseau revient pour de bon et tout ce qui attendait finit par passer. */
  async calm(): Promise<void> {
    this.network.mode = 'ok'
    await this.network.deliverAll()
    this.phone.online()
    this.phone.retry()
    await this.phone.outbox.flush()
    await this.network.settle()
  }

  /** Une photo déjà traitée ne revient jamais à l'écran. */
  checkScreen(): void {
    const { current, next } = this.phone.queue.getState()
    for (const photo of [current, next]) {
      if (photo) expect(`${photo.id} ${this.expected.get(photo.id)?.status}`).toBe(`${photo.id} to_sort`)
    }
  }

  serverPhotos(): Map<string, Expected> {
    const rows = this.api.sqlite.prepare('SELECT id, status, love FROM photo ORDER BY id').all() as {
      id: string
      status: Expected['status']
      love: number | null
    }[]
    const tags = this.api.sqlite.prepare('SELECT photo_id, tag_id FROM photo_tag ORDER BY tag_id').all() as {
      photo_id: string
      tag_id: string
    }[]
    return new Map(
      rows.map(({ id, status, love }) => [
        id,
        { status, love, subjects: tags.filter((tag) => tag.photo_id === id).map((tag) => tag.tag_id) },
      ]),
    )
  }

  /** Le serveur pense exactement comme l'utilisatrice, et a reçu chaque geste une seule fois. */
  checkServer(): void {
    expect(this.phone.outbox.getState()).toEqual({ pending: 0, sending: false, error: null })
    const expected = [...this.expected].map(
      ([id, photo]) => [id, { ...photo, subjects: [...photo.subjects].sort() }] as const,
    )
    expect(this.serverPhotos()).toEqual(new Map(expected))
    const journal = this.api.sqlite.prepare('SELECT id FROM event ORDER BY id').all() as { id: string }[]
    expect(journal.map((row) => row.id)).toEqual([...this.recorded].sort())
  }

  /** Les jetons correspondent toujours aux paliers, et les paliers aux photos. */
  checkTokens(strict: boolean): void {
    const state = this.api.sqlite.prepare('SELECT tokens, global_level FROM game_state').get() as {
      tokens: number
      global_level: number
    }
    const levels = new Map(
      (
        this.api.sqlite.prepare('SELECT tag_id, level FROM progress').all() as {
          tag_id: string
          level: number
        }[]
      ).map((row) => [row.tag_id, row.level]),
    )
    const kept = [...this.expected.values()].filter((photo) => photo.status !== 'rejected')
    let earned = state.global_level * PER_GLOBAL.tokens
    for (const subject of SUBJECT_IDS) {
      const level = levels.get(subject) ?? 0
      const reached = Math.floor(
        kept.filter((photo) => photo.subjects.includes(subject)).length / PER_SUBJECT.photos,
      )
      // Écarter une photo depuis la galerie ne reprend pas un palier déjà fêté.
      if (strict) expect(`${subject} ${level}`).toBe(`${subject} ${reached}`)
      else expect(level).toBeGreaterThanOrEqual(reached)
      earned += level * PER_SUBJECT.tokens
    }
    const reached = Math.floor(this.idsWith('sorted').length / PER_GLOBAL.photos)
    if (strict) expect(state.global_level).toBe(reached)
    else expect(state.global_level).toBeGreaterThanOrEqual(reached)
    expect(state.tokens).toBe(earned)
  }

  /** Trie tout ce qui se présente, jusqu'à ce que l'écran n'ait plus de photo. */
  async sortEverything(): Promise<void> {
    for (let i = 0; i < PHOTO_COUNT * 2 && this.phone.current; i++) {
      await this.play({ do: 'garder', sujets: [], waouh: false, rafale: false })
    }
  }

  leftToSort(): string[] {
    return this.idsWith('to_sort')
  }
}

const steps = fc.array(action, { maxLength: 40, size: 'max' })
const RANDOM_RUNS = Number(process.env.RANDOM_RUNS ?? 0)
const options = RANDOM_RUNS > 0 ? { numRuns: RANDOM_RUNS } : { numRuns: 100, seed: 20261222 }
const TIMEOUT_MS = 60_000 + RANDOM_RUNS * 200

async function playAll(actions: Action[], afterEach?: (game: Game) => void): Promise<Game> {
  const game = new Game()
  await game.begin()
  for (const step of actions) {
    await game.play(step)
    afterEach?.(game)
  }
  return game
}

describe('tri joué au hasard', { timeout: TIMEOUT_MS }, () => {
  it('le serveur finit toujours d’accord avec ce qui a été fait, sans geste perdu ni doublé', async () => {
    await fc.assert(
      fc.property(steps, async (actions) => {
        const game = await playAll(actions)
        await game.calm()
        game.checkServer()
        expect(game.phone.session.done).toBe(game.counted)
      }),
      options,
    )
  })

  it('les jetons correspondent toujours aux photos', async () => {
    await fc.assert(
      fc.property(steps, async (actions) => {
        const game = await playAll(actions)
        await game.calm()
        const strict = !actions.some(
          (step) => step.do === 'écarter depuis la galerie' || step.do === 'sortir de la corbeille',
        )
        game.checkTokens(strict)
      }),
      options,
    )
  })

  it('une photo déjà triée ne revient jamais à l’écran', async () => {
    await fc.assert(
      fc.property(steps, async (actions) => {
        await playAll(actions, (game) => game.checkScreen())
      }),
      options,
    )
  })

  it('aucune photo n’est oubliée, même sans rouvrir l’app', async () => {
    await fc.assert(
      fc.property(steps, async (actions) => {
        const game = await playAll(actions)
        await game.calm()
        await game.sortEverything()
        expect(game.leftToSort()).toEqual([])
      }),
      options,
    )
  })

  it('une fois le calme revenu, le compteur dit le bon nombre de photos', async () => {
    await fc.assert(
      fc.property(steps, async (actions) => {
        const game = await playAll(actions)
        await game.calm()
        expect(game.phone.queue.getState().remaining).toBe(game.leftToSort().length)
      }),
      options,
    )
  })
})

/** Trouvés par ces tests le 22/12, puis corrigés : les suites les plus courtes, une par une. */
describe('défauts corrigés', () => {
  const keep: Action = { do: 'garder', sujets: [], waouh: false, rafale: false }

  it('app ouverte sans réseau : les photos arrivent quand la connexion revient', async () => {
    const game = await playAll([
      { do: 'réseau', mode: 'coupé' },
      { do: 'fermer et rouvrir' },
      { do: 'réseau', mode: 'ok' },
    ])
    expect(game.phone.current).not.toBeNull()
  })

  it('app ouverte sans réseau : elle réessaie aussi toute seule', async () => {
    const game = await playAll([{ do: 'réseau', mode: 'coupé' }, { do: 'fermer et rouvrir' }])
    game.network.mode = 'ok'
    await game.play({ do: 'réessayer' })
    expect(game.phone.current).not.toBeNull()
  })

  it('une photo sortie de la corbeille revient pendant la partie', async () => {
    const game = await playAll([
      { ...keep, rafale: true },
      { do: 'sortir de la corbeille', n: 0 },
    ])
    await game.sortEverything()
    expect(game.leftToSort()).toEqual([])
  })

  it('app rouverte avec un geste en attente : la photo déjà triée ne revient pas', async () => {
    const game = await playAll([
      { do: 'réseau', mode: 'lent' },
      keep,
      { do: 'fermer et rouvrir' },
      // Le serveur prépare la liste des photos, reçoit ensuite le geste, et la liste arrive
      // en dernier : elle contient encore la photo, que plus rien ne signale comme triée.
      { do: 'livrer', n: 2 },
      { do: 'livrer', n: 1 },
      { do: 'livrer', n: 2 },
      { do: 'livrer', n: 1 },
    ])
    expect(game.phone.current).not.toBeNull()
    game.checkScreen()
  })
})
