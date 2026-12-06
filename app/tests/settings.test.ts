import { describe, expect, it } from 'vitest'
import { defaultWheelConfig } from '../shared/wheelConfig'
import { addNode } from '../src/lib/wheelEdit'
import { createTestApi } from './fake-cloudflare'

describe('la roue réglée est gardée en ligne (demande du 05/12)', () => {
  it('donne la roue de départ, puis celle enregistrée, puis revient au départ', async () => {
    const api = createTestApi()
    const first = await (await api.request('/api/settings/wheel')).json()
    expect(first).toEqual({ config: defaultWheelConfig(), custom: false })

    const config = addNode(defaultWheelConfig(), [], { type: 'tag', id: 'custom-golden' })
    const saved = await api.json('PUT', '/api/settings/wheel', { config })
    expect(saved.status).toBe(200)
    expect(await (await api.request('/api/settings/wheel')).json()).toEqual({ config, custom: true })

    await api.request('/api/settings/wheel', { method: 'DELETE' })
    const reset = (await (await api.request('/api/settings/wheel')).json()) as { custom: boolean }
    expect(reset.custom).toBe(false)
  })

  it('refuse une roue mal formée', async () => {
    const api = createTestApi()
    const response = await api.json('PUT', '/api/settings/wheel', {
      config: { version: 1, root: [{ type: 'folder', id: 'tags', label: '', children: [] }], hidden: [] },
    })
    expect(response.status).toBe(400)
  })
})
