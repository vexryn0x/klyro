import { validatePldProgram } from '@klyro/core'
import * as v from 'valibot'
import { EDITOR_MODULES, type EditorModule } from './editorModules'
import { MAX_FSM_INPUTS } from './fsm/stateTableGenerator'
import type { ProjectSections } from './projectState'

const FORMAT = 'klyro-project'
const VERSION = 1
const MAX_FILE_BYTES = 1024 * 1024
const SIZE_ERROR = 'Klyro project files must be 1 MiB or smaller.'

const identifier = v.pipe(
  v.string(),
  v.nonEmpty(),
  v.check((key) => !Object.hasOwn(Object.prototype, key) && key !== 'prototype')
)
const bit = v.picklist([0, 1])
const bitMap = v.record(identifier, bit)
const finiteNumber = v.pipe(v.number(), v.finite())

const pldSchema = v.pipe(
  v.object({
    version: v.literal(1),
    device: v.picklist(['pal', 'pla', 'registered']),
    inputs: v.array(
      v.object({
        name: v.string(),
        feedback: v.exactOptional(v.pipe(v.number(), v.integer())),
      })
    ),
    outputs: v.array(
      v.object({
        name: v.string(),
        mode: v.picklist(['combinational', 'registered']),
        initial: bit,
      })
    ),
    terms: v.array(
      v.object({
        enabled: v.boolean(),
        literals: v.array(v.nullable(bit)),
        outputs: v.array(v.pipe(v.number(), v.integer())),
      })
    ),
  }),
  v.check((program) => validatePldProgram(program) === null)
)

const boardNode = v.picklist([
  'main-input-clock-panel',
  'main-output-panel',
  'ic-chip-1',
  'ic-chip-2',
  'ic-chip-3',
  'ic-chip-4',
  'ic-chip-5',
])
const boardSchema = v.pipe(
  v.object({
    version: v.string(),
    icSlots: v.array(
      v.object({
        slotId: v.pipe(v.string(), v.regex(/^slot-[1-5]$/)),
        icDefinition: v.nullable(
          v.object({
            partNumber: v.string(),
            name: v.string(),
            packageType: v.string(),
            family: v.string(),
            delay: finiteNumber,
            vcc: v.pipe(v.number(), v.integer()),
            gnd: v.pipe(v.number(), v.integer()),
            pldProgram: v.exactOptional(pldSchema),
          })
        ),
      })
    ),
    edges: v.array(
      v.object({
        id: identifier,
        source: boardNode,
        sourceHandle: v.nullable(identifier),
        target: boardNode,
        targetHandle: v.nullable(identifier),
      })
    ),
    inputStates: v.record(identifier, v.boolean()),
    isPowerOn: v.boolean(),
  }),
  v.check(
    ({ icSlots, edges }) =>
      new Set(icSlots.map((slot) => slot.slotId)).size === icSlots.length &&
      new Set(edges.map((edge) => edge.id)).size === edges.length
  )
)

const kmapSchema = v.pipe(
  v.object({
    version: v.literal('1.0'),
    variables: v.picklist([2, 3, 4, 5]),
    variableNames: v.array(v.string()),
    cellValues: v.array(v.picklist([0, 1, 'X'])),
  }),
  v.check(({ variables, cellValues }) => cellValues.length === 2 ** variables)
)

const fsmSchema = v.pipe(
  v.object({
    states: v.array(
      v.object({
        id: identifier,
        name: v.string(),
        x: finiteNumber,
        y: finiteNumber,
        isInitial: v.boolean(),
        mooreOutputs: bitMap,
      })
    ),
    transitions: v.array(
      v.object({
        id: identifier,
        fromState: identifier,
        toState: identifier,
        condition: v.string(),
        mealyOutputs: bitMap,
      })
    ),
    inputs: v.pipe(v.array(identifier), v.maxLength(MAX_FSM_INPUTS)),
    outputs: v.array(identifier),
    machineType: v.picklist(['moore', 'mealy']),
    encoding: v.picklist(['binary', 'gray', 'one-hot']),
    inputValues: bitMap,
    viewMode: v.picklist(['diagram', 'asm', 'split']),
  }),
  v.check(({ states, transitions }) => {
    const stateIds = new Set(states.map((state) => state.id))
    return (
      stateIds.size === states.length &&
      new Set(transitions.map((transition) => transition.id)).size ===
        transitions.length &&
      transitions.every(
        ({ fromState, toState }) =>
          stateIds.has(fromState) && stateIds.has(toState)
      )
    )
  })
)

const fileHeader = v.object({
  format: v.literal(FORMAT),
  version: v.literal(VERSION),
})
const fileSchema = v.object({
  ...fileHeader.entries,
  name: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  activeModule: v.picklist(EDITOR_MODULES.map(({ id }) => id)),
  sections: v.object({
    board: boardSchema,
    kmap: kmapSchema,
    fsm: fsmSchema,
    pld: pldSchema,
  }),
})

interface PortableProject {
  name: string
  activeModule: EditorModule
  sections: ProjectSections
}

function validateProjectFile(value: unknown) {
  const result = v.safeParse(fileSchema, value, { abortEarly: true })
  if (!result.success) {
    const [root, section] = result.issues[0].path ?? []
    if (root?.key === 'sections' && typeof section?.key === 'string') {
      throw new Error(`The project file contains invalid ${section.key} data.`)
    }
    throw new Error('The Klyro project file is incomplete or invalid.')
  }
  return result.output
}

export function encodeProjectFile(project: PortableProject): Blob {
  const file = validateProjectFile({
    format: FORMAT,
    version: VERSION,
    ...project,
  })
  const blob = new Blob([JSON.stringify(file, null, 2) + '\n'], {
    type: 'application/json',
  })
  if (blob.size > MAX_FILE_BYTES) throw new Error(SIZE_ERROR)
  return blob
}

export async function readProjectFile(file: Blob): Promise<PortableProject> {
  if (file.size > MAX_FILE_BYTES) throw new Error(SIZE_ERROR)
  const text = await file.text()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('The project file is not valid JSON.')
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('format' in value) ||
    value.format !== FORMAT
  ) {
    throw new Error('Choose a Klyro project file (.klyro.json).')
  }
  if (!v.is(fileHeader, value)) {
    throw new Error('This Klyro project file version is not supported.')
  }
  const { name, activeModule, sections } = validateProjectFile(value)
  return { name, activeModule, sections }
}
