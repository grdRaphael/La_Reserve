import { describe, expect, it } from 'vitest'
import { assignGroups, secondsOf } from '../shared/groups'

/** Les heures de l'échantillon réel (dossier « export test app »), au centième près. */
const SAMPLE: [string, string][] = [
  ['1542', '2024-10-10T18:52:09.34'],
  ['1543', '2024-10-10T18:52:11.82'],
  ['1544', '2024-10-10T18:52:17.57'],
  ['1545', '2024-10-10T18:52:21.82'],
  ['1554', '2024-10-10T18:55:05.26'],
  ['1847', '2024-10-17T20:03:06.93'],
  ['1848', '2024-10-17T20:03:25.55'],
  ['1849', '2024-10-17T20:03:26.66'],
  ['1850', '2024-10-17T20:03:28.22'],
  ['1852', '2024-10-17T20:04:10.17'],
  ['1853', '2024-10-17T20:04:11.57'],
  ['1854', '2024-10-17T20:04:47.34'],
  ['1855', '2024-10-17T20:04:49.93'],
  ['1883', '2024-10-17T20:21:48.18'],
  ['1893', '2024-10-18T18:27:13.29'],
  ['1895', '2024-10-18T18:27:17.15'],
  ['1897', '2024-10-18T18:27:25.27'],
  ['1898', '2024-10-18T18:27:34.70'],
  ['1899', '2024-10-18T18:27:42.26'],
  ['2055', '2024-10-18T19:26:50.79'],
  ['2056', '2024-10-18T19:26:50.89'],
  ['2057', '2024-10-18T19:26:57.68'],
  ['2058', '2024-10-18T19:26:57.77'],
  ['2059', '2024-10-18T19:26:57.86'],
  ['2060', '2024-10-18T19:26:57.94'],
  ['2186', '2024-10-18T19:42:03.25'],
  ['2187', '2024-10-18T19:42:03.35'],
  ['2188', '2024-10-18T19:42:04.39'],
  ['2189', '2024-10-18T19:42:05.06'],
  ['2191', '2024-10-18T19:46:21.03'],
]

/** Les groupes, sous forme de listes de numéros de photo. */
function groupsOf(ids: Map<string, string>): string[][] {
  const groups = new Map<string, string[]>()
  for (const [id, group] of ids) groups.set(group, [...(groups.get(group) ?? []), id])
  return [...groups.values()]
}

describe('rafales et séries (tickets n°33 et 34)', () => {
  it('lit l’heure de l’appareil au centième', () => {
    const whole = secondsOf('2024-10-18T19:26:50') ?? 0
    expect((secondsOf('2024-10-18T19:26:50.79') ?? 0) - whole).toBeCloseTo(0.79)
    expect((secondsOf('2024-10-18T19:26:50.8') ?? 0) - whole).toBeCloseTo(0.8)
    expect(secondsOf(null)).toBeNull()
    expect(secondsOf('pas une date')).toBeNull()
  })

  it('retrouve les scènes de l’échantillon réel, vérifiées à l’œil', () => {
    const ids = assignGroups(SAMPLE.map(([id, takenAt]) => ({ id, folder: 'Afrique du Sud', takenAt })))
    expect(groupsOf(ids)).toEqual([
      ['1542', '1543', '1544', '1545'], // girafe
      ['1847', '1848', '1849', '1850'], // lion derrière la clôture
      ['1852', '1853'], // le même lion, de près (42 s plus tard : autre groupe)
      ['1854', '1855'], // un autre lion, de face
      ['1893', '1895', '1897', '1898', '1899'], // rhinocéros
      ['2055', '2056', '2057', '2058', '2059', '2060'], // guépard, malgré les 7 s au milieu
      ['2186', '2187', '2188', '2189'], // coucher de soleil, malgré le recadrage
    ])
  })

  it('ne mélange pas deux dossiers, ni les photos sans heure', () => {
    const ids = assignGroups([
      { id: 'a', folder: 'Lions', takenAt: '2024-10-15T07:12:00' },
      { id: 'b', folder: 'Zèbres', takenAt: '2024-10-15T07:12:01' },
      { id: 'c', folder: 'Lions', takenAt: null },
    ])
    expect(ids.size).toBe(0)
  })

  it('coupe une longue séance au bout de 2 minutes', () => {
    // Une photo toutes les 20 s pendant 3 min 20 : deux groupes, pas un seul bloc.
    const photos = Array.from({ length: 11 }, (_, i) => ({
      id: `p${String(i).padStart(2, '0')}`,
      folder: 'Guépard',
      takenAt: `2024-10-18T19:${String(30 + Math.floor((i * 20) / 60)).padStart(2, '0')}:${String((i * 20) % 60).padStart(2, '0')}`,
    }))
    expect(groupsOf(assignGroups(photos)).map((group) => group.length)).toEqual([7, 4])
  })
})
