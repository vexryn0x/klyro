import { create } from 'zustand'
import { temporal } from 'zundo'
import type { Edge } from '@xyflow/react'
import type { SignalState } from '@/lib/simulationEngine'

interface EditorEdgesState {
  edges: Edge[]
  setEdges: (edges: Edge[]) => void
  removeNodeEdges: (nodeId: string) => void
  edgeSignals: Record<string, SignalState>
  setEdgeSignals: (edgeSignals: Record<string, SignalState>) => void
  hoveredEdgeId: string | null
  setHoveredEdgeId: (id: string | null) => void
}

export const useEditorEdgesStore = create<EditorEdgesState>()(
  temporal(
    (set) => ({
      edges: [],
      setEdges: (edges) => set({ edges }),
      removeNodeEdges: (nodeId) =>
        set((state) => {
          const edges = state.edges.filter(
            (edge) => edge.source !== nodeId && edge.target !== nodeId
          )
          if (edges.length === state.edges.length) return state

          const hoveredEdgeId = edges.some(
            ({ id }) => id === state.hoveredEdgeId
          )
            ? state.hoveredEdgeId
            : null
          return { edges, hoveredEdgeId }
        }),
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
