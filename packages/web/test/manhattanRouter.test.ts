import { describe, expect, it } from 'vitest'
import {
  BOARD,
  BOARD_BOUNDS,
  computeManhattanDetails,
  routeBoardEdges,
  waypointsToPathWithBridges,
  type Point,
} from '@/lib/manhattanRouter'

const output = 'main-output-panel'
const input = 'main-input-clock-panel'
const chip1 = 'ic-chip-1'
const chip2 = 'ic-chip-2'

function wire(
  id: string,
  source: string,
  from: Point,
  target: string,
  to: Point
) {
  return {
    id,
    source,
    sourceX: from.x,
    sourceY: from.y,
    target,
    targetX: to.x,
    targetY: to.y,
  }
}

describe('Board routing tracks', () => {
  it('reuses a corridor lane for disjoint runs, separating overlapping runs by the preferred pitch', () => {
    const edges = [
      wire('near', chip1, { x: 284, y: 265 }, output, { x: 246, y: 130 }),
      wire('far', chip2, { x: 534, y: 265 }, output, { x: 526, y: 130 }),
      wire('overlap', chip1, { x: 284, y: 287 }, output, { x: 206, y: 130 }),
    ]
    const original = routeBoardEdges(edges.filter(({ id }) => id !== 'far'))
    const routes = routeBoardEdges(edges)
    const corridorY = (id: string) => routes.get(id)!.waypoints.at(-2)!.y

    expect([corridorY('near'), corridorY('overlap')]).toContain(
      corridorY('far')
    )
    expect(Math.abs(corridorY('near') - corridorY('overlap'))).toBe(
      BOARD.CORRIDOR_PITCH
    )
    expect(corridorY('near')).toBe(original.get('near')!.waypoints.at(-2)!.y)
    expect(corridorY('overlap')).toBe(
      original.get('overlap')!.waypoints.at(-2)!.y
    )
    expect(routeBoardEdges([...edges].reverse())).toEqual(routes)
  })

  it('reuses a channel track only when the vertical runs have clearance', () => {
    const across = (id: string, fromY: number, toY: number) =>
      wire(id, chip1, { x: 284, y: fromY }, chip2, { x: 436, y: toY })
    const edges = [
      across('upper', 265, 309),
      across('lower', 331, 375),
      across('overlap', 287, 331),
    ]
    const routes = routeBoardEdges(edges)
    const trackX = (id: string) => routes.get(id)!.waypoints[1]!.x

    expect(trackX('upper')).toBe(trackX('lower'))
    expect(Math.abs(trackX('upper') - trackX('overlap'))).toBe(
      BOARD.CHANNEL_PITCH
    )
    for (const edge of edges) {
      const points = routes.get(edge.id)!.waypoints
      expect(points[0]).toEqual({ x: edge.sourceX, y: edge.sourceY })
      expect(points.at(-1)).toEqual({ x: edge.targetX, y: edge.targetY })
      points.slice(1).forEach((point, index) => {
        const previous = points[index]!
        expect(point.x === previous.x || point.y === previous.y).toBe(true)
      })
    }
  })

  it('gives a panel fan-out one corridor trunk while keeping other signals separate', () => {
    const branch = (
      id: string,
      handle: string,
      x: number,
      target: string,
      targetX: number
    ) => ({
      ...wire(id, input, { x, y: 590 }, target, { x: targetX, y: 309 }),
      sourceHandle: handle,
    })
    const routes = routeBoardEdges([
      branch('near', 'input-0', 726, chip1, 284),
      branch('far', 'input-0', 726, chip2, 436),
      branch('unrelated', 'input-1', 686, chip2, 436),
    ])
    const departureY = (id: string) => routes.get(id)!.waypoints[1]!.y
    expect(departureY('near')).toBe(departureY('far'))
    expect(Math.abs(departureY('near') - departureY('unrelated'))).toBe(
      BOARD.CORRIDOR_PITCH
    )
  })

  it('keeps overlapping runs distinct when it has to compress corridor lanes', () => {
    const edges = Array.from({ length: 16 }, (_, index) =>
      wire(`wire-${index}`, output, { x: 726, y: 130 }, output, {
        x: 86 + index * 40,
        y: 130,
      })
    )
    const routes = routeBoardEdges(edges)
    const laneYs = [...routes.values()].map(({ waypoints }) => waypoints[1]!.y)
    expect(new Set(laneYs).size).toBe(edges.length)
    expect(Math.min(...laneYs)).toBeGreaterThanOrEqual(
      BOARD_BOUNDS.TOP_CORRIDOR.min
    )
    expect(Math.max(...laneYs)).toBeLessThanOrEqual(
      BOARD_BOUNDS.TOP_CORRIDOR.max
    )
  })

  it('uses the real panel leg for a crossover and preserves panel-to-panel endpoints', () => {
    const across = wire('across', output, { x: 86, y: 130 }, output, {
      x: 500,
      y: 130,
    })
    const leg = wire('leg', output, { x: 200, y: 130 }, chip1, {
      x: 284,
      y: 265,
    })
    const through = wire('through', input, { x: 1100, y: 590 }, output, {
      x: 660,
      y: 130,
    })
    const routes = routeBoardEdges([across, leg, through])
    const horizontal = routes.get(across.id)!
    const legRoute = routes.get(leg.id)!
    const throughRoute = routes.get(through.id)!

    expect(horizontal.otherVerticalSegments).toContainEqual({
      x: 200,
      minY: 130,
      maxY: legRoute.waypoints[1]!.y,
    })
    expect(horizontal.path).toContain(' A ')
    expect(throughRoute.waypoints[0]).toEqual({ x: 1100, y: 590 })
    expect(throughRoute.waypoints.at(-1)).toEqual({ x: 660, y: 130 })
    expect(horizontal.otherVerticalSegments).toContainEqual({
      x: throughRoute.waypoints[2]!.x,
      minY: throughRoute.waypoints[3]!.y,
      maxY: throughRoute.waypoints[2]!.y,
    })
    expect(
      computeManhattanDetails(
        { x: 86, y: 130 },
        { x: 500, y: 130 },
        [across, leg, through],
        across.id
      )
    ).toEqual(horizontal)
  })

  it('draws distinct bridge hops for close crossings and one hop for a shared track', () => {
    const path = waypointsToPathWithBridges(
      [
        { x: 100, y: 200 },
        { x: 20, y: 200 },
      ],
      [50, 45, 50].map((x) => ({ x, minY: 160, maxY: 240 }))
    )
    expect(path.match(/ A /g)).toHaveLength(2)
  })
})
