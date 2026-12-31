export interface Point {
  x: number
  y: number
}

export type PortSide = 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM'
export type EndpointType = 'TOP_PANEL' | 'BOTTOM_PANEL' | 'IC_PIN' | 'UNKNOWN'

export interface EndpointInfo {
  point: Point
  side: PortSide
  type: EndpointType
  channelIndex: number
  chipIndex: number
}

export interface MinimalEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null | undefined
  targetHandle?: string | null | undefined
  sourceX?: number | undefined
  sourceY?: number | undefined
  targetX?: number | undefined
  targetY?: number | undefined
}

export const BOARD = {
  CANVAS_X_ALIGN: 50,
  WORKSPACE_Y: 150,
  WORKSPACE_HEIGHT: 420,
  WORKSPACE_BOTTOM: 570,
  OUTPUT_BOTTOM_Y: 130,
  INPUT_TOP_Y: 590,
  CHIP_SLOTS: [
    { left: 160, right: 310, top: 250, bottom: 470, center: 235 },
    { left: 410, right: 560, top: 250, bottom: 470, center: 485 },
    { left: 660, right: 810, top: 250, bottom: 470, center: 735 },
    { left: 910, right: 1060, top: 250, bottom: 470, center: 985 },
    { left: 1160, right: 1310, top: 250, bottom: 470, center: 1235 },
  ],
  CHANNEL_CENTERS: [105, 360, 610, 860, 1110, 1370],
  TOP_CORRIDOR_Y: 195,
  BOTTOM_CORRIDOR_Y: 525,
  CORRIDOR_SPLIT_Y: 360,
  CHANNEL_PITCH: 10,
  CORRIDOR_PITCH: 10,
  CORNER_RADIUS: 4,
}

export const BOARD_BOUNDS = {
  WORKSPACE_LEFT: 50,
  WORKSPACE_RIGHT: 1450,
  WORKSPACE_TOP: 150,
  WORKSPACE_BOTTOM: 570,

  // Channel X boundaries (inside blue board with safe margins):
  CHANNEL_RANGES: [
    { min: 85, max: 135, center: 105 },
    { min: 330, max: 390, center: 360 },
    { min: 580, max: 640, center: 610 },
    { min: 830, max: 890, center: 860 },
    { min: 1080, max: 1140, center: 1110 },
    { min: 1330, max: 1415, center: 1370 },
  ],

  // Corridors Y boundaries:
  TOP_CORRIDOR: { min: 168, max: 228, center: 195 },
  BOTTOM_CORRIDOR: { min: 490, max: 552, center: 525 },
}

/**
 * Resolves deterministic pin/handle canvas coordinates for any node and handle ID
 * to guarantee that all edges know real spatial coordinates even when unmounted.
 */
export function resolveHandlePosition(
  nodeId?: string,
  handleId?: string | null,
  fallbackPoint?: Point
): Point {
  if (!nodeId) return fallbackPoint ?? { x: 100, y: 100 }

  // 1. Output Panel (Top): Pins 15 down to 0, then VCC
  if (nodeId === 'main-output-panel') {
    const startX = 86
    const pitch = 40
    const handleY = BOARD.OUTPUT_BOTTOM_Y
    if (!handleId) return { x: startX, y: handleY }
    if (handleId === 'pin-VCC') {
      return { x: startX + 16 * pitch, y: handleY }
    }
    const pinNum = parseInt(handleId.replace('pin-', ''), 10)
    if (!isNaN(pinNum) && pinNum >= 0 && pinNum <= 15) {
      const index = 15 - pinNum
      return { x: startX + index * pitch, y: handleY }
    }
    return { x: startX, y: handleY }
  }

  // 2. Input & Clock Panel (Bottom): Pins 15 down to 0, GND, Clocks
  if (nodeId === 'main-input-clock-panel') {
    const startX = 86
    const pitch = 40
    const handleY = BOARD.INPUT_TOP_Y
    if (!handleId) return { x: startX, y: handleY }
    if (handleId === 'input-gnd') {
      return { x: startX + 16 * pitch + 16, y: handleY }
    }
    if (handleId.startsWith('input-')) {
      const pinNum = parseInt(handleId.replace('input-', ''), 10)
      if (!isNaN(pinNum) && pinNum >= 0 && pinNum <= 15) {
        const index = 15 - pinNum
        return { x: startX + index * pitch, y: handleY }
      }
    }
    if (handleId.startsWith('clock-')) {
      const firstClockX = 1018
      const clockMap: Record<string, number> = {
        'clock-10': firstClockX,
        'clock-5': firstClockX + pitch,
        'clock-1': firstClockX + 2 * pitch,
        'clock-0.5': firstClockX + 3 * pitch,
      }
      return { x: clockMap[handleId] ?? firstClockX, y: handleY }
    }
    return { x: startX, y: handleY }
  }

  // 3. IC Base Nodes: ic-chip-1 to ic-chip-5
  if (nodeId.startsWith('ic-chip-')) {
    const chipNum = parseInt(nodeId.replace('ic-chip-', ''), 10)
    const chipIndex = isNaN(chipNum) ? 0 : Math.max(0, Math.min(4, chipNum - 1))
    const chipLeftX = 160 + chipIndex * 250
    const chipTopY = 250
    const leftHandleX = chipLeftX + 26
    const rightHandleX = chipLeftX + 124

    if (handleId && handleId.startsWith('pin-')) {
      const pinNum = parseInt(handleId.replace('pin-', ''), 10)
      let rowIndex: number
      let sideIsLeft: boolean
      if (pinNum <= 10) {
        sideIsLeft = true
        rowIndex = pinNum - 1
      } else {
        sideIsLeft = false
        if (pinNum <= 14) rowIndex = 14 - pinNum
        else if (pinNum <= 16) rowIndex = 16 - pinNum
        else rowIndex = 20 - pinNum
      }
      const handleY = chipTopY + 15 + Math.max(0, rowIndex) * 22
      return {
        x: sideIsLeft ? leftHandleX : rightHandleX,
        y: handleY,
      }
    }
    return { x: leftHandleX, y: chipTopY + 50 }
  }

  return fallbackPoint ?? { x: 100, y: 100 }
}

export function classifyEndpoint(
  point: Point,
  nodeId?: string,
  handleId?: string | null
): EndpointInfo {
  if (nodeId === 'main-output-panel') {
    return {
      point,
      side: 'BOTTOM',
      type: 'TOP_PANEL',
      channelIndex: -1,
      chipIndex: -1,
    }
  }
  if (nodeId === 'main-input-clock-panel') {
    return {
      point,
      side: 'TOP',
      type: 'BOTTOM_PANEL',
      channelIndex: -1,
      chipIndex: -1,
    }
  }
  if (nodeId && nodeId.startsWith('ic-chip-')) {
    const chipNum = parseInt(nodeId.replace('ic-chip-', ''), 10)
    const chipIndex = isNaN(chipNum) ? 0 : Math.max(0, Math.min(4, chipNum - 1))
    const slot = BOARD.CHIP_SLOTS[chipIndex] ?? {
      center: 235 + chipIndex * 250,
    }
    if (point && point.x > 0) {
      const isLeft = point.x <= slot.center
      return {
        point,
        side: isLeft ? 'LEFT' : 'RIGHT',
        type: 'IC_PIN',
        channelIndex: isLeft ? chipIndex : chipIndex + 1,
        chipIndex,
      }
    }
    if (handleId && handleId.startsWith('pin-')) {
      const pinNum = parseInt(handleId.replace('pin-', ''), 10)
      const isLeft = pinNum <= 7 || (pinNum <= 10 && pinNum > 0)
      return {
        point,
        side: isLeft ? 'LEFT' : 'RIGHT',
        type: 'IC_PIN',
        channelIndex: isLeft ? chipIndex : chipIndex + 1,
        chipIndex,
      }
    }
  }
  if (point.y < BOARD.WORKSPACE_Y) {
    return {
      point,
      side: 'BOTTOM',
      type: 'TOP_PANEL',
      channelIndex: -1,
      chipIndex: -1,
    }
  }
  if (point.y > BOARD.WORKSPACE_BOTTOM) {
    return {
      point,
      side: 'TOP',
      type: 'BOTTOM_PANEL',
      channelIndex: -1,
      chipIndex: -1,
    }
  }
  let closestChip = 0
  let minDist = Infinity
  for (let i = 0; i < BOARD.CHIP_SLOTS.length; i++) {
    const slot = BOARD.CHIP_SLOTS[i]
    if (!slot) continue
    const dist = Math.abs(point.x - slot.center)
    if (dist < minDist) {
      minDist = dist
      closestChip = i
    }
  }
  const slot = BOARD.CHIP_SLOTS[closestChip]
  const center = slot ? slot.center : 235
  const isLeft = point.x <= center
  return {
    point,
    side: isLeft ? 'LEFT' : 'RIGHT',
    type: 'IC_PIN',
    channelIndex: isLeft ? closestChip : closestChip + 1,
    chipIndex: closestChip,
  }
}

export function getNearestChannelIndex(x: number): number {
  let bestIdx = 0
  let bestDist = Infinity
  for (let i = 0; i < BOARD.CHANNEL_CENTERS.length; i++) {
    const cX = BOARD.CHANNEL_CENTERS[i] ?? 0
    const d = Math.abs(x - cX)
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  return bestIdx
}

const CORRIDOR_BOUNDS = {
  TOP: BOARD_BOUNDS.TOP_CORRIDOR,
  BOTTOM: BOARD_BOUNDS.BOTTOM_CORRIDOR,
}

type Corridor = keyof typeof CORRIDOR_BOUNDS

interface PlannedEdge {
  id: string
  source: Point
  target: Point
  sourceInfo: EndpointInfo
  targetInfo: EndpointInfo
  topology: 'INTRA_CHANNEL' | Corridor | 'PANEL_TO_PANEL'
  channelS: number
  channelT: number
  panelNetId: string | undefined
}

function planEdgeTopology(
  edge: MinimalEdge,
  sourcePt: Point,
  targetPt: Point
): PlannedEdge {
  const sourceInfo = classifyEndpoint(
    sourcePt,
    edge.source,
    edge.sourceHandle ?? null
  )
  const targetInfo = classifyEndpoint(
    targetPt,
    edge.target,
    edge.targetHandle ?? null
  )
  let topology: PlannedEdge['topology']
  let channelS = sourceInfo.channelIndex
  let channelT = targetInfo.channelIndex
  const isSourcePanel =
    sourceInfo.type === 'TOP_PANEL' || sourceInfo.type === 'BOTTOM_PANEL'
  const isTargetPanel =
    targetInfo.type === 'TOP_PANEL' || targetInfo.type === 'BOTTOM_PANEL'

  if (isSourcePanel && isTargetPanel && sourceInfo.type !== targetInfo.type) {
    topology = 'PANEL_TO_PANEL'
    const midX = (sourcePt.x + targetPt.x) / 2
    channelS = getNearestChannelIndex(midX)
    channelT = channelS
  } else if (
    sourceInfo.type === 'TOP_PANEL' ||
    targetInfo.type === 'TOP_PANEL'
  ) {
    topology = 'TOP'
  } else if (
    sourceInfo.type === 'BOTTOM_PANEL' ||
    targetInfo.type === 'BOTTOM_PANEL'
  ) {
    topology = 'BOTTOM'
  } else {
    // Both are IC pins
    if (channelS === channelT) {
      topology = 'INTRA_CHANNEL'
    } else {
      const avgY = (sourcePt.y + targetPt.y) / 2
      topology = avgY < BOARD.CORRIDOR_SPLIT_Y ? 'TOP' : 'BOTTOM'
    }
  }
  return {
    id: edge.id,
    source: sourcePt,
    target: targetPt,
    sourceInfo,
    targetInfo,
    topology,
    channelS,
    channelT,
    panelNetId:
      isSourcePanel && edge.sourceHandle
        ? JSON.stringify([edge.source, edge.sourceHandle])
        : undefined,
  }
}

function simplifyPath(points: Point[]): Point[] {
  if (points.length <= 2) return points
  const result: Point[] = [points[0]!]
  for (let i = 1; i < points.length - 1; i++) {
    const prev = result[result.length - 1]!
    const curr = points[i]!
    const next = points[i + 1]!
    if (curr.x === prev.x && curr.y === prev.y) continue
    const sameX =
      prev.x === curr.x &&
      curr.x === next.x &&
      (curr.y - prev.y) * (next.y - curr.y) >= 0
    const sameY =
      prev.y === curr.y &&
      curr.y === next.y &&
      (curr.x - prev.x) * (next.x - curr.x) >= 0
    if (!sameX && !sameY) {
      result.push(curr)
    }
  }
  result.push(points[points.length - 1]!)
  return result
}

export function manhattanRoute(
  source: Point,
  target: Point,
  allEdges: MinimalEdge[] = [],
  currentEdgeId?: string,
  edgeIndex = 0
): Point[] {
  const result = computeManhattanDetails(
    source,
    target,
    allEdges,
    currentEdgeId,
    edgeIndex
  )
  return result.waypoints
}

export interface ManhattanRouteResult {
  waypoints: Point[]
  path: string
  otherVerticalSegments: Array<{ x: number; minY: number; maxY: number }>
}

interface TrackRun {
  edgeId: string
  start: number
  end: number
}

function assignTracks(
  runs: TrackRun[],
  bounds: { min: number; max: number; center: number },
  preferredPitch: number
): Map<string, number> {
  const clearance = 2 * BOARD.CORNER_RADIUS
  const sortedRuns = [...runs].sort(
    (a, b) => a.start - b.start || a.edgeId.localeCompare(b.edgeId)
  )
  const laneEnds: number[] = []
  const laneByEdge = new Map<string, number>()

  for (const run of sortedRuns) {
    let lane = laneEnds.findIndex((end) => end + clearance <= run.start)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = run.end
    laneByEdge.set(run.edgeId, lane)
  }

  const count = laneEnds.length
  if (count === 0) return new Map()

  const pitch = Math.min(
    preferredPitch,
    (bounds.max - bounds.min) / (count + 1)
  )
  const halfSpan = ((count - 1) * pitch) / 2
  const center = Math.max(
    bounds.min + halfSpan,
    Math.min(bounds.center, bounds.max - halfSpan)
  )

  return new Map(
    Array.from(laneByEdge, ([edgeId, lane]) => [
      edgeId,
      center + lane * pitch - halfSpan,
    ])
  )
}

function addRun(runs: TrackRun[], edgeId: string, a: number, b: number) {
  if (a !== b) {
    runs.push({ edgeId, start: Math.min(a, b), end: Math.max(a, b) })
  }
}

function assignChannelTracks(plans: PlannedEdge[]) {
  const runs = BOARD_BOUNDS.CHANNEL_RANGES.map((): TrackRun[] => [])
  for (const plan of plans) {
    const { id, source, target, topology, channelS, channelT } = plan
    if (topology === 'INTRA_CHANNEL') {
      addRun(runs[channelS]!, id, source.y, target.y)
    } else if (topology === 'PANEL_TO_PANEL') {
      addRun(
        runs[channelS]!,
        id,
        CORRIDOR_BOUNDS.TOP.min,
        CORRIDOR_BOUNDS.BOTTOM.max
      )
    } else {
      // Reserve the leg up to the far edge of the corridor until its Y is known.
      const farY =
        topology === 'TOP'
          ? CORRIDOR_BOUNDS.TOP.min
          : CORRIDOR_BOUNDS.BOTTOM.max
      if (channelS >= 0) addRun(runs[channelS]!, id, source.y, farY)
      if (channelT >= 0) addRun(runs[channelT]!, id, target.y, farY)
    }
  }

  return BOARD_BOUNDS.CHANNEL_RANGES.map((bounds, index) =>
    assignTracks(runs[index]!, bounds, BOARD.CHANNEL_PITCH)
  )
}

function corridorTrackId(plan: PlannedEdge, corridor: Corridor): string {
  const departure = plan.sourceInfo.type === 'TOP_PANEL' ? 'TOP' : 'BOTTOM'
  if (plan.panelNetId && departure === corridor) {
    return `panel:${plan.panelNetId}`
  }
  return `edge:${plan.id}`
}

export function routeBoardEdges(
  edges: MinimalEdge[]
): Map<string, ManhattanRouteResult> {
  const plans = edges.map((edge) =>
    planEdgeTopology(
      edge,
      edge.sourceX !== undefined && edge.sourceY !== undefined
        ? { x: edge.sourceX, y: edge.sourceY }
        : resolveHandlePosition(edge.source, edge.sourceHandle),
      edge.targetX !== undefined && edge.targetY !== undefined
        ? { x: edge.targetX, y: edge.targetY }
        : resolveHandlePosition(edge.target, edge.targetHandle)
    )
  )
  const channelTracks = assignChannelTracks(plans)
  const corridorRuns: Record<Corridor, Map<string, TrackRun>> = {
    TOP: new Map(),
    BOTTOM: new Map(),
  }
  const addCorridorRun = (
    plan: PlannedEdge,
    corridor: Corridor,
    a: number,
    b: number
  ) => {
    if (a === b) return
    const id = corridorTrackId(plan, corridor)
    // Fan-outs from the same terminal share a trunk in their departure
    // corridor; all of these runs have the same terminal X in common.
    const existing = corridorRuns[corridor].get(id)
    corridorRuns[corridor].set(id, {
      edgeId: id,
      start: Math.min(a, b, existing?.start ?? Infinity),
      end: Math.max(a, b, existing?.end ?? -Infinity),
    })
  }
  const getChannelX = (channel: number, id: string, pinX: number) =>
    channelTracks[channel]?.get(id) ?? BOARD.CHANNEL_CENTERS[channel] ?? pinX

  const turns = plans.map((plan) => {
    const { id, topology, channelS, channelT, source, target, sourceInfo } =
      plan
    const sourceX = getChannelX(channelS, id, source.x)
    const targetX = getChannelX(channelT, id, target.x)
    const sourceIsTop = sourceInfo.type === 'TOP_PANEL'

    if (topology === 'PANEL_TO_PANEL') {
      addCorridorRun(plan, 'TOP', sourceX, sourceIsTop ? source.x : target.x)
      addCorridorRun(plan, 'BOTTOM', sourceX, sourceIsTop ? target.x : source.x)
    } else if (topology !== 'INTRA_CHANNEL') {
      addCorridorRun(plan, topology, sourceX, targetX)
    }
    return { ...plan, sourceX, targetX }
  })
  const corridorTracks = {
    TOP: assignTracks(
      [...corridorRuns.TOP.values()],
      CORRIDOR_BOUNDS.TOP,
      BOARD.CORRIDOR_PITCH
    ),
    BOTTOM: assignTracks(
      [...corridorRuns.BOTTOM.values()],
      CORRIDOR_BOUNDS.BOTTOM,
      BOARD.CORRIDOR_PITCH
    ),
  }
  const getCorridorY = (corridor: Corridor, plan: PlannedEdge) =>
    corridorTracks[corridor].get(corridorTrackId(plan, corridor)) ??
    CORRIDOR_BOUNDS[corridor].center

  const routes = turns.map((plan) => {
    const { id, topology, source, target, sourceInfo, sourceX, targetX } = plan
    let points: Point[]
    if (topology === 'INTRA_CHANNEL') {
      points =
        source.y === target.y
          ? [source, target]
          : [
              source,
              { x: sourceX, y: source.y },
              { x: sourceX, y: target.y },
              target,
            ]
    } else if (topology === 'PANEL_TO_PANEL') {
      const sourceIsTop = sourceInfo.type === 'TOP_PANEL'
      const departureY = getCorridorY(sourceIsTop ? 'TOP' : 'BOTTOM', plan)
      const arrivalY = getCorridorY(sourceIsTop ? 'BOTTOM' : 'TOP', plan)
      points = [
        source,
        { x: source.x, y: departureY },
        { x: sourceX, y: departureY },
        { x: sourceX, y: arrivalY },
        { x: target.x, y: arrivalY },
        target,
      ]
    } else {
      const y = getCorridorY(topology, plan)
      points = [
        source,
        { x: sourceX, y: source.y },
        { x: sourceX, y },
        { x: targetX, y },
        { x: targetX, y: target.y },
        target,
      ]
    }
    return { id, waypoints: simplifyPath(points) }
  })

  // Use the same geometry for bridges and for the visible wires.
  const verticalSegments = routes
    .flatMap(({ id, waypoints }) => {
      const segments = []
      for (let i = 1; i < waypoints.length; i++) {
        const a = waypoints[i - 1]!
        const b = waypoints[i]!
        if (a.x === b.x && a.y !== b.y) {
          segments.push({
            id,
            x: a.x,
            minY: Math.min(a.y, b.y),
            maxY: Math.max(a.y, b.y),
          })
        }
      }
      return segments
    })
    .sort((a, b) => a.x - b.x || a.minY - b.minY || a.maxY - b.maxY)

  return new Map(
    routes.map(({ id, waypoints }) => {
      const otherVerticalSegments = verticalSegments
        .filter((segment) => segment.id !== id)
        .map(({ x, minY, maxY }) => ({ x, minY, maxY }))
      return [
        id,
        {
          waypoints,
          path: waypointsToPathWithBridges(waypoints, otherVerticalSegments),
          otherVerticalSegments,
        },
      ]
    })
  )
}

export function computeManhattanDetails(
  source: Point,
  target: Point,
  allEdges: MinimalEdge[] = [],
  currentEdgeId?: string,
  edgeIndex = 0
): ManhattanRouteResult {
  const current = allEdges.find((edge) => edge.id === currentEdgeId)
  const edge: MinimalEdge = {
    ...(current ?? {
      id: currentEdgeId ?? `edge-${edgeIndex}`,
      source: '',
      target: '',
    }),
    sourceX: source.x,
    sourceY: source.y,
    targetX: target.x,
    targetY: target.y,
  }
  const edges = allEdges.filter((other) => other.id !== edge.id)
  return routeBoardEdges([...edges, edge]).get(edge.id)!
}

/**
 * Converts orthogonal waypoints to SVG path with rounded 90-degree corners
 * and upward schematic bridge jumper arches ('⌒') wherever crossing other vertical wires.
 */
export function waypointsToPathWithBridges(
  points: Point[],
  otherVerticalSegments: Array<{ x: number; minY: number; maxY: number }> = [],
  radius = BOARD.CORNER_RADIUS
): string {
  if (points.length < 2) return ''
  const start = points[0]
  if (!start) return ''
  let d = `M ${start.x} ${start.y}`

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!
    const curr = points[i]!
    const next = points[i + 1]

    const isHorizontal = curr.y === prev.y && curr.x !== prev.x

    if (isHorizontal) {
      const y = curr.y
      const x1 = prev.x
      const x2 = curr.x
      const dir = x2 > x1 ? 1 : -1
      const minX = Math.min(x1, x2)
      const maxX = Math.max(x1, x2)

      // Shared vertical tracks need one hop. Separate crossings need
      // separate hops, narrowed when the tracks are close together.
      const crossings = [
        ...new Set(
          otherVerticalSegments
            .filter(
              ({ x, minY, maxY }) =>
                x > minX + 8 && x < maxX - 8 && y > minY + 2 && y < maxY - 2
            )
            .map(({ x }) => x)
        ),
      ].sort((a, b) => dir * (a - b))

      for (const [index, cx] of crossings.entries()) {
        const previous = crossings[index - 1]
        const nextCrossing = crossings[index + 1]
        const bridgeRadius = Math.min(
          4,
          previous === undefined ? 4 : 0.45 * Math.abs(cx - previous),
          nextCrossing === undefined ? 4 : 0.45 * Math.abs(nextCrossing - cx)
        )
        const approachX = cx - dir * bridgeRadius
        const exitX = cx + dir * bridgeRadius
        d += ` L ${approachX} ${y}`
        // Upward arc jumper hop:
        // When moving left-to-right (dir > 0), sweep-flag 0 produces upward arc.
        // When moving right-to-left (dir < 0), sweep-flag 1 produces upward arc.
        const sweep = dir > 0 ? 0 : 1
        d += ` A ${bridgeRadius} ${bridgeRadius} 0 0 ${sweep} ${exitX} ${y}`
      }

      if (!next || radius <= 0) {
        d += ` L ${curr.x} ${curr.y}`
        continue
      }
    }

    if (!next || radius <= 0) {
      d += ` L ${curr.x} ${curr.y}`
      continue
    }

    // Corner rounding using quadratic bezier curve
    const r = Math.min(
      radius,
      Math.abs(curr.x - prev.x) / 2,
      Math.abs(curr.y - prev.y) / 2,
      Math.abs(next.x - curr.x) / 2,
      Math.abs(next.y - curr.y) / 2
    )
    const dx1 = curr.x - prev.x
    const dy1 = curr.y - prev.y
    const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1)
    const dx2 = next.x - curr.x
    const dy2 = next.y - curr.y
    const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2)

    if (len1 === 0 || len2 === 0 || r < 0.5) {
      d += ` L ${curr.x} ${curr.y}`
      continue
    }

    const p1 = { x: curr.x - (dx1 / len1) * r, y: curr.y - (dy1 / len1) * r }
    const p2 = { x: curr.x + (dx2 / len2) * r, y: curr.y + (dy2 / len2) * r }
    d += ` L ${p1.x} ${p1.y} Q ${curr.x} ${curr.y} ${p2.x} ${p2.y}`
  }

  return d
}

export function waypointsToPath(
  points: Point[],
  radius = BOARD.CORNER_RADIUS
): string {
  return waypointsToPathWithBridges(points, [], radius)
}
