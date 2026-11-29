// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { seriousViolations } from './axe'

describe('axe helper', () => {
  it('reports a real violation (a button with no name), so a clean result means something', async () => {
    const { container } = render(<button type="button" />)
    expect((await seriousViolations(container)).join(' ')).toContain('button-name')
  })
})
