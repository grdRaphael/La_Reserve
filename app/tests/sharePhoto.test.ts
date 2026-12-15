import { describe, expect, it, vi } from 'vitest'
import { deliver } from '../src/lib/shareDelivery'

const file = new File(['x'], 'la-reserve-abc.jpg', { type: 'image/jpeg' })
const failing = (name: string) => async () => {
  throw Object.assign(new Error(name), { name })
}

describe('partager une photo', () => {
  it('envoie la photo à la feuille de partage', async () => {
    const share = vi.fn(async () => undefined)
    const save = vi.fn()
    expect(await deliver(file, { share, canShare: () => true }, save)).toBe('shared')
    expect(share).toHaveBeenCalledWith({ files: [file] })
    expect(save).not.toHaveBeenCalled()
  })

  it('télécharge la photo quand le partage de fichiers n’existe pas', async () => {
    const save = vi.fn()
    expect(await deliver(file, {}, save)).toBe('downloaded')
    expect(await deliver(file, { share: vi.fn(), canShare: () => false }, save)).toBe('downloaded')
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('distingue un partage annulé, un tap trop ancien et une vraie erreur', async () => {
    const run = (name: string) => deliver(file, { share: failing(name), canShare: () => true }, vi.fn())
    expect(await run('AbortError')).toBe('cancelled')
    expect(await run('NotAllowedError')).toBe('retry')
    await expect(run('DataError')).rejects.toThrow('DataError')
  })
})
