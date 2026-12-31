import type { Edge } from '@xyflow/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeSequentialLab } from '@/lib/board/sequentialLabs'
import { useBoardStore } from '@/stores/useBoardStore'
import { useEditorEdgesStore } from '@/stores/useEditorEdgesStore'

const board = useBoardStore.getState()
const wires = useEditorEdgesStore.getState()
const currentWires = () => useEditorEdgesStore.getState().edges

const chip = makeSequentialLab('d').icSlots[0]!.icDefinition!
const input = 'main-input-clock-panel'
const output = 'main-output-panel'
const incoming = {
  id: 'incoming',
  source: input,
  sourceHandle: 'input-0',
  target: 'ic-chip-1',
  targetHandle: 'pin-1',
}
const outgoing = { id: 'outgoing', source: 'ic-chip-1', target: output }
const panelWire = (id: string): Edge => ({ id, source: output, target: output })

beforeEach(() => board.resetBoard())

describe('Board wire history', () => {
  it('removes wires to a deleted chip from both history stacks and keeps unrelated edits', () => {
    board.assignIC('slot-1', chip)
    const baseline = [incoming, outgoing]
    const first = panelWire('first')
    const second = panelWire('second')
    wires.replaceEdges(baseline)
    wires.setEdges([...baseline, first])
    wires.setEdges([...baseline, first, second])
    wires.restoreWireHistory('undo')

    board.removeIC('slot-1')
    expect(currentWires()).toEqual([first])
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([first, second])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([first])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([])
  })

  it('discards redo for an already undone wire when its chip is removed', () => {
    board.assignIC('slot-1', chip)
    wires.setEdges([incoming])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([])

    board.removeIC('slot-1')
    board.assignIC('slot-1', chip)
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([])
  })

  it('undoes and redoes deliberate wiring to an empty socket in order', () => {
    const valid = panelWire('valid')
    wires.setEdges([valid])
    wires.setEdges([valid, incoming])
    wires.setEdges([valid])

    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([valid, incoming])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([valid])
    wires.setEdges([valid])
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([valid, incoming])
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([valid])
  })

  it('starts fresh after a reset or circuit replacement, even for wires between panels', () => {
    const original = panelWire('old')
    const undone = panelWire('undone')
    wires.setEdges([original])
    wires.setEdges([original, undone])
    wires.restoreWireHistory('undo')

    board.resetBoard()
    wires.restoreWireHistory('undo')
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([])

    const replacement = panelWire('new')
    wires.replaceEdges([replacement])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([replacement])
    wires.setEdges([replacement, undone])
    wires.restoreWireHistory('undo')
    expect(currentWires()).toEqual([replacement])
    wires.restoreWireHistory('redo')
    expect(currentWires()).toEqual([replacement, undone])
  })
})
