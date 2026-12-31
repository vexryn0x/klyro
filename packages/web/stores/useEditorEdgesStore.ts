import { create } from 'zustand'
import { temporal } from 'zundo'
import type { Edge } from '@xyflow/react'
import type { SignalState } from '@/lib/simulationEngine'

interface EditorEdgesState {
  edges: Edge[]
  setEdges: (edges: Edge[]) => void
  replaceEdges: (edges: Edge[]) => void
  removeNodeEdges: (nodeId: string) => void
  restoreWireHistory: (direction: 'undo' | 'redo') => void
  edgeSignals: Record<string, SignalState>
  setEdgeSignals: (edgeSignals: Record<string, SignalState>) => void
  hoveredEdgeId: string | null
  setHoveredEdgeId: (id: string | null) => void
}

type WireSnapshot = Partial<Pick<EditorEdgesState, 'edges'>>

function sameWires(first: Edge[], second: Edge[]) {
  return (
    first.length === second.length &&
    first.every((edge, index) => edge === second[index])
  )
}

function pruneHistory(
  snapshots: WireSnapshot[],
  current: Edge[],
  keepWire: (edge: Edge) => boolean
): WireSnapshot[] {
  const pruned: WireSnapshot[] = []
  let newer = current
  // Undo and redo both read from the end of their respective stacks.
  for (let index = snapshots.length - 1; index >= 0; index--) {
    const edges = snapshots[index]?.edges?.filter(keepWire)
    if (!edges || sameWires(edges, newer)) continue
    pruned.push({ edges })
    newer = edges
  }
  return pruned.reverse()
}

function withoutRecording(change: () => void) {
  const { isTracking, pause, resume } = useEditorEdgesStore.temporal.getState()
  if (isTracking) pause()
  try {
    change()
  } finally {
    if (isTracking) resume()
  }
}

export const useEditorEdgesStore = create<EditorEdgesState>()(
  temporal(
    (set, get) => ({
      edges: [],
      setEdges: (edges) =>
        set((state) => (sameWires(state.edges, edges) ? state : { edges })),
      replaceEdges: (edges) => {
        withoutRecording(() => {
          useEditorEdgesStore.temporal.getState().clear()
          set({ edges, hoveredEdgeId: null, edgeSignals: {} })
        })
      },
      removeNodeEdges: (nodeId) => {
        const state = get()
        const keepWire = (edge: Edge) =>
          edge.source !== nodeId && edge.target !== nodeId
        const edges = state.edges.filter(keepWire)
        const history = useEditorEdgesStore.temporal
        const { pastStates, futureStates } = history.getState()

        // A wire-only snapshot cannot restore the deleted IC. Strip its wires
        // even if they exist only in redo or the socket is filled again later.
        withoutRecording(() => {
          history.setState({
            pastStates: pruneHistory(pastStates, edges, keepWire),
            futureStates: pruneHistory(futureStates, edges, keepWire),
          })
          if (edges.length === state.edges.length) return
          const hoveredEdgeId = edges.some(
            ({ id }) => id === state.hoveredEdgeId
          )
            ? state.hoveredEdgeId
            : null
          set({ edges, hoveredEdgeId })
        })
      },
      restoreWireHistory: (direction) => {
        useEditorEdgesStore.temporal.getState()[direction]()
        const { edges, hoveredEdgeId } = get()
        if (hoveredEdgeId && !edges.some(({ id }) => id === hoveredEdgeId)) {
          set({ hoveredEdgeId: null })
        }
      },
      edgeSignals: {},
      setEdgeSignals: (edgeSignals) => set({ edgeSignals }),
      hoveredEdgeId: null,
      setHoveredEdgeId: (hoveredEdgeId) => set({ hoveredEdgeId }),
    }),
    {
      partialize: (state) => ({ edges: state.edges }),
      equality: (past, current) => past.edges === current.edges,
    }
  )
)
