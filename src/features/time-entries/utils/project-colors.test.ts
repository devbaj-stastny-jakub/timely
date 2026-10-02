import { describe, expect, it } from 'vitest'

import { projectColorSlots } from './project-colors'

const use = (day: number, projectKey: string | null, issueKey: string | null = null) => ({
  projectKey,
  issueKey,
  startedAt: new Date(2026, 8, day),
})

describe('projectColorSlots', () => {
  it('gives projects slots in first-use order, inferring them from issue keys', () => {
    expect(
      projectColorSlots([use(5, 'TW'), use(2, 'QAP'), use(1, null, 'TW-111'), use(3, null)]),
    ).toEqual({ TW: 0, QAP: 1 })
  })

  it('cycles past the palette without shifting older projects', () => {
    const keys = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    const slots = projectColorSlots(keys.map((key, index) => use(index + 1, key)))
    expect(slots).toMatchObject({ A: 0, F: 5, G: 0 })
  })
})
