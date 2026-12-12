import { describe, expect, it } from 'vitest'
import {
  copySelection,
  countActions,
  type Dir,
  type FileHandle,
  planCopy,
  planXmp,
  selectDecisions,
  writeXmp,
} from '../src/lib/lightroom/folder'
import {
  buildXmp,
  type Decision,
  decisionsFromTables,
  isOurXmp,
  keywordPaths,
  xmpPath,
} from '../src/lib/lightroom/xmp'
import { buildZip, crc32 } from '../src/lib/lightroom/zip'

const lion: Decision = {
  id: 'p1',
  sourcePath: '2024/Lions/IMG_1',
  sourceFormat: 'CR3+JPG',
  status: 'sorted',
  love: 4,
  sharpness: 3,
  category: 'animals',
  tags: [
    { kind: 'subject', label: 'Lion', category: 'animals' },
    { kind: 'defect', label: 'Barrière', category: null },
  ],
  usages: ['expo', 'insta'],
}

describe('le tri traduit pour Lightroom (ticket n°47)', () => {
  it('rassemble les décisions à partir des tables de la base', () => {
    const decisions = decisionsFromTables({
      tag: [
        { id: 'lion', kind: 'subject', category: 'animals', label: 'Lion', hidden: 0 },
        { id: 'old', kind: 'free', category: null, label: 'Ancien', hidden: 1 },
      ],
      photo: [
        {
          id: 'p1',
          source_path: '2024/Lions/IMG_1',
          source_format: 'CR3+JPG',
          status: 'sorted',
          love: 4,
          sharpness: 3,
          category: 'animals',
        },
      ],
      photo_tag: [
        { photo_id: 'p1', tag_id: 'lion' },
        { photo_id: 'p1', tag_id: 'old' },
      ],
      photo_usage: [
        { photo_id: 'p1', usage: 'expo', enabled: 1 },
        { photo_id: 'p1', usage: 'archive', enabled: 0 },
      ],
    })
    expect(decisions).toEqual([
      {
        id: 'p1',
        sourcePath: '2024/Lions/IMG_1',
        sourceFormat: 'CR3+JPG',
        status: 'sorted',
        love: 4,
        sharpness: 3,
        category: 'animals',
        tags: [{ kind: 'subject', label: 'Lion', category: 'animals' }],
        usages: ['expo'],
      },
    ])
  })

  it('range les mots-clés sous « La Réserve »', () => {
    expect(keywordPaths(lion)).toEqual([
      'La Réserve|Animaux',
      'La Réserve|Animaux|Lion',
      'La Réserve|Défauts|Barrière',
      'La Réserve|Usages|Expo',
      'La Réserve|Usages|Insta',
      'La Réserve|Coup de cœur|Waouh',
      'La Réserve|Netteté|Nette',
    ])
  })

  it('écrit les étoiles, le drapeau « Retenue » et les mots-clés', () => {
    const xmp = buildXmp(lion)
    expect(xmp).toContain('xmp:Rating="5"')
    expect(xmp).toContain('xmpDM:pick="1"')
    expect(xmp).toContain('<rdf:li>La Réserve|Animaux|Lion</rdf:li>')
    expect(xmp).toContain('<rdf:li>Lion</rdf:li>')
    expect(xmp).not.toContain('<rdf:li>La Réserve</rdf:li>')
    expect(isOurXmp(xmp)).toBe(true)
  })

  it('marque une photo écartée « Rejetée », sans étoiles', () => {
    const xmp = buildXmp({ ...lion, status: 'rejected', love: 2, usages: [] })
    expect(xmp).toContain('xmpDM:pick="-1"')
    expect(xmp).not.toContain('xmp:Rating')
    expect(xmp).toContain('La Réserve|Écartée')
  })

  it('échappe les caractères spéciaux des tags', () => {
    const xmp = buildXmp({ ...lion, tags: [{ kind: 'free', label: 'Toi & moi <3', category: null }] })
    expect(xmp).toContain('Toi &amp; moi &lt;3')
  })

  it('ne touche jamais à un XMP où Lightroom a écrit ses réglages', () => {
    expect(
      isOurXmp(buildXmp(lion).replace('<rdf:Description', '<rdf:Description crs:Exposure2012="+0.5"')),
    ).toBe(false)
    expect(isOurXmp('<x:xmpmeta xmlns:xmp="http://ns.adobe.com/xap/1.0/"/>')).toBe(false)
    expect(xmpPath('2024/Lions/IMG_1')).toBe('2024/Lions/IMG_1.xmp')
  })
})

describe('le zip des XMP', () => {
  it('calcule le CRC-32 standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('range chaque fichier avec son chemin et son contenu', () => {
    const zip = buildZip([
      { path: 'Été/IMG_1.xmp', content: 'bonjour' },
      { path: 'IMG_2.xmp', content: 'salut' },
    ])
    const view = new DataView(zip.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    const nameLength = view.getUint16(26, true)
    expect(new TextDecoder().decode(zip.subarray(30, 30 + nameLength))).toBe('Été/IMG_1.xmp')
    expect(new TextDecoder().decode(zip.subarray(30 + nameLength, 30 + nameLength + 7))).toBe('bonjour')
    const end = zip.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
  })
})

// ── Un disque dur en mémoire, avec la même interface que le sélecteur de dossier ──

type Tree = { [name: string]: string | Tree }

function memoryDir(name: string, tree: Tree): Dir {
  return {
    name,
    async *values() {
      for (const [key, value] of Object.entries(tree))
        yield { kind: typeof value === 'string' ? 'file' : 'directory', name: key }
    },
    async getDirectoryHandle(child, options) {
      let value = tree[child]
      if (value === undefined && options?.create) value = tree[child] = {}
      if (typeof value !== 'object') throw new DOMException('introuvable', 'NotFoundError')
      return memoryDir(child, value)
    },
    async getFileHandle(child, options) {
      if (tree[child] === undefined && options?.create) tree[child] = ''
      if (typeof tree[child] !== 'string') throw new DOMException('introuvable', 'NotFoundError')
      const handle: FileHandle = {
        name: child,
        getFile: async () => new File([tree[child] as string], child),
        createWritable: async () => {
          let content = ''
          return {
            write: async (data) => {
              content += typeof data === 'string' ? data : await data.text()
            },
            close: async () => {
              tree[child] = content
            },
          }
        },
      }
      return handle
    },
  }
}

describe('le tri rapporté sur le disque dur (ticket n°48)', () => {
  const decisions: Decision[] = [
    lion,
    { ...lion, id: 'p2', sourcePath: '2024/Lions/IMG_2', love: 3, usages: [] },
    { ...lion, id: 'p3', sourcePath: '2024/Lions/IMG_3', usages: [] },
    { ...lion, id: 'p4', sourcePath: '2024/Lions/IMG_4' },
    { ...lion, id: 'p5', sourcePath: '2024/Zèbres/IMG_5', sourceFormat: 'JPG' },
    { ...lion, id: 'p6', sourcePath: '2024/Lions/IMG_6', status: 'to_sort' },
    { ...lion, id: 'p7', sourcePath: '2023/IMG_7' },
  ]

  function disk(): Tree {
    return {
      '2024': {
        Lions: {
          'IMG_1.CR3': 'raw1',
          'IMG_1.JPG': 'jpg1',
          'IMG_2.CR3': 'raw2',
          // Un ancien XMP de l'app, à mettre à jour.
          'IMG_2.xmp': buildXmp({ ...lion, id: 'p2', love: 1 }),
          'IMG_3.CR3': 'raw3',
          // Un XMP où Lightroom a écrit des réglages : intouchable.
          'IMG_3.XMP': '<x:xmpmeta crs:Exposure2012="+1"/>',
          'IMG_4.cr3': 'raw4',
          'IMG_4.xmp': buildXmp({ ...lion, id: 'p4', sourcePath: '2024/Lions/IMG_4' }),
          'IMG_6.CR3': 'raw6',
        },
        Zèbres: { 'IMG_5.JPG': 'jpg5' },
      },
    }
  }

  it('prévoit chaque fichier avant d’écrire, puis n’écrit que les nouveaux et les mises à jour', async () => {
    const tree = disk()
    const plan = await planXmp(memoryDir('Afrique', tree), decisions)
    expect(countActions(plan.tasks)).toEqual({ create: 1, update: 1, same: 1, keep: 1, missing: 1 })
    expect(plan.jpgOnly).toBe(1)
    expect(plan.unsorted).toBe(1)

    const lions = (tree['2024'] as Tree).Lions as Tree
    expect(lions['IMG_1.xmp']).toBeUndefined() // rien n'est écrit pendant l'aperçu

    const result = await writeXmp(plan.tasks)
    expect(result).toEqual({ written: 2, failed: [] })
    expect(lions['IMG_1.xmp']).toBe(buildXmp(lion))
    expect(lions['IMG_2.xmp']).toContain('xmp:Rating="4"')
    expect(lions['IMG_3.XMP']).toBe('<x:xmpmeta crs:Exposure2012="+1"/>')
    expect(lions['IMG_1.CR3']).toBe('raw1') // les originaux ne bougent pas
  })

  it('copie une sélection avec ses XMP, en gardant les sous-dossiers, et sans recopier', async () => {
    const source = memoryDir('Afrique', disk())
    const destTree: Tree = {}
    const destination = memoryDir('Pour Lightroom', destTree)
    const expo = selectDecisions(decisions, 'expo')
    expect(expo.map((d) => d.id)).toEqual(['p1', 'p4', 'p5', 'p7'])

    const plan = await planCopy(source, expo)
    expect(plan.missing.map((d) => d.id)).toEqual(['p7'])
    expect(plan.bytes).toBe(4 + 4 + 4 + 4)

    expect(await copySelection(plan.tasks, destination)).toEqual({ copied: 4, skipped: 0, failed: [] })
    const lions = (destTree['2024'] as Tree).Lions as Tree
    expect(Object.keys(lions).sort()).toEqual([
      'IMG_1.CR3',
      'IMG_1.JPG',
      'IMG_1.xmp',
      'IMG_4.cr3',
      'IMG_4.xmp',
    ])
    expect((destTree['2024'] as Tree).Zèbres).toEqual({ 'IMG_5.JPG': 'jpg5' })

    expect(await copySelection(plan.tasks, destination)).toEqual({ copied: 0, skipped: 4, failed: [] })
  })
})
