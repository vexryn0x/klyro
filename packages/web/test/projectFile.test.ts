import { createPldProgram } from '@klyro/core'
import { describe, expect, it } from 'vitest'
import { makeSequentialLab } from '@/lib/board/sequentialLabs'
import { encodeProjectFile, readProjectFile } from '@/lib/projectFile'
import type { ProjectSections } from '@/lib/projectState'

const sections: ProjectSections = {
  board: makeSequentialLab('d'),
  kmap: {
    version: '1.0',
    variables: 2,
    variableNames: ['A', 'B'],
    cellValues: [0, 1, 'X', 0],
  },
  fsm: {
    states: [],
    transitions: [],
    inputs: ['X'],
    outputs: ['Z'],
    machineType: 'mealy',
    encoding: 'binary',
    inputValues: { X: 0 },
    viewMode: 'diagram',
  },
  pld: createPldProgram(),
}
const project = {
  name: 'Portable test',
  activeModule: 'pld' as const,
  sections,
}
const jsonFile = (payload: unknown) => new Blob([JSON.stringify(payload)])

describe('portable project files', () => {
  it('versions the file and preserves the editable sections and opening module', async () => {
    const file = encodeProjectFile(project)
    expect(JSON.parse(await file.text())).toMatchObject({
      format: 'klyro-project',
      version: 1,
    })
    const restored = await readProjectFile(file)
    expect(restored).toMatchObject({
      name: project.name,
      activeModule: project.activeModule,
      sections: {
        board: { edges: sections.board.edges },
        kmap: sections.kmap,
        fsm: sections.fsm,
        pld: sections.pld,
      },
    })
    expect(await encodeProjectFile(restored).text()).toBe(await file.text())
  })

  it('strips storage metadata and unknown properties before loading a project', async () => {
    const restored = await readProjectFile(
      jsonFile({
        format: 'klyro-project',
        version: 1,
        projectId: 'old-project-id',
        userId: 'old-user-id',
        ...project,
        sections: {
          ...sections,
          fsm: { ...sections.fsm, reset: 'unexpected property' },
        },
      })
    )
    expect(restored).not.toHaveProperty('projectId')
    expect(restored).not.toHaveProperty('userId')
    expect(restored.sections.fsm).toEqual(sections.fsm)
  })

  it('rejects broken JSON, unsupported versions, oversized files, and invalid module data', async () => {
    await expect(readProjectFile(new Blob(['{']))).rejects.toThrow('valid JSON')
    await expect(
      readProjectFile(new Blob([' '.repeat(1024 * 1024 + 1)]))
    ).rejects.toThrow('1 MiB')
    await expect(
      readProjectFile(
        jsonFile({ format: 'klyro-project', version: 2, ...project })
      )
    ).rejects.toThrow('version is not supported')
    await expect(
      readProjectFile(
        jsonFile({
          format: 'klyro-project',
          version: 1,
          ...project,
          sections: {
            ...sections,
            fsm: { ...sections.fsm, states: [{}] },
          },
        })
      )
    ).rejects.toThrow('invalid fsm data')
  })
})
