import axe from 'axe-core'

/**
 * Runs axe-core over a rendered element and returns the serious and critical violations.
 * jsdom has no layout, so the colour-contrast rule cannot run here; contrast is checked by hand
 * (see the review notes) and by the browser pass.
 */
export async function seriousViolations(container: Element): Promise<string[]> {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'})`)
}
