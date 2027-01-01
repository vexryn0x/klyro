import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import {
  expect,
  request,
  test,
  type BrowserContext,
  type Page,
} from '@playwright/test'

const backend = 'http://127.0.0.1:54321'
const origin = 'http://127.0.0.1:3107'
const anon = process.env.KLYRO_E2E_ANON ?? ''
const service = process.env.KLYRO_E2E_ADMIN ?? ''
const headers = (key: string, token = key) => ({
  apikey: key,
  Authorization: `Bearer ${token}`,
})
const path = (id: string, module: string) => `/editor/${id}?module=${module}`
const save = (page: Page) => page.getByTitle('Save project (Ctrl+S)').click()

async function setSop(page: Page, value: string) {
  const input = page.getByLabel('Load SOP')
  await input.fill(value)
  await input.press('Enter')
}

async function openDFlipFlopLab(page: Page) {
  await page.goto(path(randomUUID(), 'board'))
  await page.getByText('Sequential labs', { exact: true }).click()
  await page.getByRole('button', { name: 'Open in new project' }).click()
  await page.waitForURL('**?lab=d')
  return new URL(page.url()).pathname.split('/').at(-1)!
}

function draftWireIds(page: Page, project: string) {
  return page.evaluate((projectId) => {
    const session = sessionStorage.getItem('klyro-editor-session')
    const draft = JSON.parse(
      localStorage.getItem(`klyro-draft-v1:guest:${projectId}:${session}`) ??
        '{}'
    )
    return draft.board?.value.edges.map((edge: { id: string }) => edge.id) ?? []
  }, project)
}

async function createUser(context: BrowserContext) {
  const server = await request.newContext({
    baseURL: backend,
    extraHTTPHeaders: headers(service),
  })
  const email = `${randomUUID()}@klyro.test`
  const password = randomUUID()
  const created = await server.post('/auth/v1/admin/users', {
    data: { email, password, email_confirm: true },
  })
  expect(created.ok()).toBe(true)
  const user = await created.json()
  const response = await server.post('/auth/v1/token?grant_type=password', {
    headers: headers(anon),
    data: { email, password },
  })
  expect(response.ok()).toBe(true)
  const session = await response.json()
  await context.addCookies([
    {
      url: origin,
      name: 'sb-127-auth-token',
      value:
        'base64-' +
        Buffer.from(
          JSON.stringify({
            ...session,
            expires_at: Math.floor(Date.now() / 1000) + session.expires_in,
          })
        ).toString('base64url'),
    },
  ])
  const client = await request.newContext({
    baseURL: backend,
    extraHTTPHeaders: headers(anon, session.access_token),
  })
  return { user, client, server }
}

async function createProject(
  client: Awaited<ReturnType<typeof request.newContext>>,
  userId: string
) {
  const id = randomUUID()
  const result = await client.post('/rest/v1/circuits', {
    data: { project_id: id, user_id: userId, name: 'Editor fixture' },
  })
  expect(result.ok()).toBe(true)
  return id
}

async function saveModule(page: Page) {
  const pending = page.waitForResponse(
    (response) =>
      response.url().includes('/rpc/klyro_save_project_sections') &&
      response.ok()
  )
  await save(page)
  return (await pending).json()
}

test('guest PLD evaluates presets and reloads independently of the K-Map', async ({
  page,
}) => {
  const id = randomUUID()
  await page.goto(path(id, 'pld'))
  await page.getByRole('button', { name: 'Full adder' }).click()
  await expect(page.getByText('7 / 8 enabled')).toBeVisible()
  const lastRow = page.getByRole('table').last().getByRole('row').last()
  await expect(lastRow.locator('td')).toHaveText(['1', '1', '1', '1', '1'])
  await page.screenshot({ path: test.info().outputPath('pld-full-adder.png') })
  await page.getByRole('button', { name: 'K-Map Visualiser' }).click()
  await setSop(page, 'AB')
  await page.getByRole('button', { name: 'PLD', exact: true }).click()
  await page.waitForURL('**?module=pld')
  await page.reload()
  await expect(page.getByText('7 / 8 enabled')).toBeVisible()
  await page.getByRole('button', { name: 'K-Map Visualiser' }).click()
  await expect(page.getByText('AB', { exact: true }).first()).toBeVisible()
})

test('guest project files transfer all four modules to a fresh browser context', async ({
  page,
  browser,
}) => {
  const original = await openDFlipFlopLab(page)
  await expect(page.locator('.react-flow__edge')).toHaveCount(7)
  await page.getByRole('button', { name: /^Rename project / }).click()
  const title = page.getByRole('textbox', { name: 'Project name' })
  await title.fill('Portable lab')
  await title.press('Enter')

  await page
    .getByRole('button', { name: 'K-Map Visualiser', exact: true })
    .click()
  await setSop(page, 'AB')
  await page.getByRole('button', { name: 'FSM', exact: true }).click()
  await page
    .getByLabel('Preset', { exact: true })
    .selectOption({ label: "Sequence Detector '101' (Mealy)" })
  await page.getByRole('button', { name: 'PLD', exact: true }).click()
  await page.getByRole('button', { name: 'Full adder' }).click()
  await expect(page.getByText('7 / 8 enabled')).toBeVisible()

  async function exportProject(editor: Page, output: string) {
    await editor.getByRole('button', { name: 'Project files' }).click()
    const pending = editor.waitForEvent('download')
    await editor.getByRole('button', { name: 'Export project file' }).click()
    const download = await pending
    expect(download.suggestedFilename()).toBe('portable-lab.klyro.json')
    const filename = test.info().outputPath(output)
    await download.saveAs(filename)
    return filename
  }

  const file = await exportProject(page, 'portable-lab.klyro.json')
  const content = JSON.parse(await readFile(file, 'utf8'))
  expect(content).toMatchObject({
    format: 'klyro-project',
    version: 1,
    name: 'Portable lab',
    activeModule: 'pld',
  })
  expect(content.sections.board.edges).toHaveLength(7)
  expect(content.sections.fsm.states.length).toBeGreaterThan(0)
  expect(content.sections.kmap.cellValues).toContain(1)

  const imported = await browser.newPage({ baseURL: origin })
  try {
    const blank = randomUUID()
    await imported.goto(path(blank, 'board'))
    await imported.getByRole('button', { name: 'Project files' }).click()
    const pending = imported.waitForEvent('filechooser')
    await imported
      .getByRole('button', { name: 'Import as new project' })
      .click()
    await (
      await pending
    ).setFiles({
      name: 'invalid.klyro.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"format":"klyro-project","version":999}'),
    })
    await expect(
      imported.getByText('This Klyro project file version is not supported.')
    ).toBeVisible()
    await expect(imported).toHaveURL(path(blank, 'board'))

    await imported.getByRole('button', { name: 'Project files' }).click()
    const retry = imported.waitForEvent('filechooser')
    await imported
      .getByRole('button', { name: 'Import as new project' })
      .click()
    await (await retry).setFiles(file)
    await imported.waitForURL('**?module=pld')
    const importedId = new URL(imported.url()).pathname.split('/').at(-1)
    expect(importedId).not.toBe(blank)
    expect(importedId).not.toBe(original)
    await expect(
      imported.getByRole('button', { name: 'Rename project Portable lab' })
    ).toBeVisible()
    await expect(imported.getByText('7 / 8 enabled')).toBeVisible()
    await imported.reload()
    await expect(
      imported.getByRole('button', { name: 'Rename project Portable lab' })
    ).toBeVisible()
    const roundTrip = await exportProject(imported, 're-exported.klyro.json')
    expect(JSON.parse(await readFile(roundTrip, 'utf8'))).toEqual(content)

    await imported.getByRole('button', { name: 'Board', exact: true }).click()
    await expect(imported.locator('.react-flow__edge')).toHaveCount(7)
    await expect(imported.getByTitle('Pin 0: 0', { exact: true })).toBeVisible()
  } finally {
    await imported.close()
  }
})

test('PLD schematic shows fixed PAL routes and shared PLA routes without changing drafts', async ({
  page,
}) => {
  const id = randomUUID()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => localStorage.setItem('klyro-theme', 'light'))
  await page.goto(path(id, 'pld'))
  const matrix = page.getByRole('button', { name: 'Matrix', exact: true })
  const schematic = page.getByRole('button', { name: 'Schematic', exact: true })
  await expect(matrix).toHaveAttribute('aria-pressed', 'true')
  const draft = () =>
    page.evaluate((project) => {
      const session = sessionStorage.getItem('klyro-editor-session')
      return localStorage.getItem(`klyro-draft-v1:guest:${project}:${session}`)
    }, id)

  const empty = await draft()
  await schematic.click()
  const pal = page.getByRole('img', { name: 'PAL circuit schematic' })
  await expect(pal.locator('[data-or-output][data-fixed="true"]')).toHaveCount(
    8
  )
  await expect(pal.locator('[data-enabled="false"]')).toHaveCount(8)
  await expect(pal).toHaveAccessibleDescription(/F = 0\. G = 0/)
  expect(await draft()).toBe(empty)

  const shared = page.getByRole('button', { name: 'Shared-term example' })
  await shared.click()
  await expect(
    pal.locator('[data-enabled="true"] [data-or-output]')
  ).toHaveCount(4)
  await expect(
    pal.locator('[data-product-term="1"] [data-or-output="F"]')
  ).toHaveCount(1)
  await expect(
    pal.locator('[data-product-term="5"] [data-or-output="G"]')
  ).toHaveCount(1)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByLabel('Device').selectOption('pla')
  await shared.click()
  const pla = page.getByRole('img', { name: 'PLA circuit schematic' })
  await expect(pla.locator('[data-enabled="true"]')).toHaveCount(3)
  await expect(
    pla.locator('[data-product-term="1"] [data-or-output]')
  ).toHaveCount(2)
  await expect(pla.locator('[data-or-output][data-fixed="true"]')).toHaveCount(
    0
  )
  await expect(pla.locator('[data-and-input]')).toHaveCount(4)
  await expect(page.getByRole('heading', { name: 'Equations' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Truth table', exact: true })
  ).toBeVisible()

  const programmed = await draft()
  await matrix.click()
  await expect(
    page.getByRole('checkbox', { name: 'P1 to G', exact: true })
  ).toBeChecked()
  await schematic.click()
  expect(await draft()).toBe(programmed)
  await page.screenshot({
    path: test.info().outputPath('pla-schematic-light.png'),
  })
  await page.reload()
  await expect(matrix).toHaveAttribute('aria-pressed', 'true')
  await schematic.click()
  await expect(
    pla.locator('[data-product-term="1"] [data-or-output]')
  ).toHaveCount(2)
})

test('PLD schematic tracks full-adder edits and stays readable in dark and narrow views', async ({
  page,
}) => {
  const id = randomUUID()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem('klyro-theme', 'dark')
    sessionStorage.setItem('klyro_mobile_dismissed', 'true')
  })
  await page.goto(path(id, 'pld'))
  await page.getByRole('button', { name: 'Full adder' }).click()
  await page.getByRole('button', { name: 'Schematic', exact: true }).click()
  const pal = page.getByRole('img', { name: 'PAL circuit schematic' })
  await expect(
    pal.locator('[data-and-input][data-inverted="true"]')
  ).toHaveCount(6)
  await expect(pal.locator('[data-product-term="8"]')).toHaveAttribute(
    'data-enabled',
    'false'
  )
  await expect(
    page.getByRole('table').getByRole('row').nth(4).locator('td')
  ).toHaveText(['0', '1', '1', '0', '1'])
  await page.screenshot({
    path: test.info().outputPath('pal-schematic-dark.png'),
  })

  await page.getByRole('button', { name: 'Matrix', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Enable P8', exact: true }).check()
  await page.getByRole('button', { name: 'Schematic', exact: true }).click()
  await expect(
    pal.locator(
      '[data-product-term="8"][data-enabled="true"] [data-product-label]'
    )
  ).toHaveText('1')
  await expect(
    page.getByRole('table').getByRole('row').nth(1).locator('td')
  ).toHaveText(['0', '0', '0', '0', '1'])

  await page.setViewportSize({ width: 390, height: 844 })
  const region = page.getByRole('region', {
    name: 'Scrollable logic schematic',
  })
  await expect
    .poll(() =>
      region.evaluate((element) => element.scrollWidth > element.clientWidth)
    )
    .toBe(true)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
})

test('PLD schematic updates only after applying a K-Map import', async ({
  page,
}) => {
  const id = randomUUID()
  await page.goto(path(id, 'k-map-visualiser'))
  await setSop(page, "A'B")
  await page.getByRole('button', { name: 'PLD', exact: true }).click()
  await page.getByRole('button', { name: 'Schematic', exact: true }).click()
  const pal = page.getByRole('img', { name: 'PAL circuit schematic' })
  await page.getByRole('button', { name: 'Preview K-Map import' }).click()
  await expect(pal.locator('[data-enabled="true"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Apply import' }).click()
  await expect(
    pal.locator(
      '[data-product-term="1"][data-enabled="true"] [data-product-label]'
    )
  ).toHaveText('A′·B')
  await expect(
    pal.locator('[data-and-input="A"][data-inverted="true"]')
  ).toHaveCount(1)
})

test('ASM keeps return paths visible and centers itself in split view', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const id = randomUUID()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((projectId) => {
    if (sessionStorage.getItem('fsm-fixture')) return
    sessionStorage.setItem('fsm-fixture', '1')
    const states = Array.from({ length: 4 }, (_, i) => ({
      id: `s${i}`,
      name: `S${i}`,
      x: 100 + i * 130,
      y: 140,
      isInitial: i === 0,
      mooreOutputs: {},
    }))
    const transitions = [1, 0, 1, 0].map((target, i) => ({
      id: `t${i}`,
      fromState: `s${i}`,
      toState: `s${target}`,
      condition: '1',
      mealyOutputs: {},
    }))
    localStorage.setItem(
      `klyro-draft-v1:guest:${projectId}`,
      JSON.stringify({
        fsm: {
          base: null,
          value: {
            states,
            transitions,
            inputs: ['X'],
            outputs: ['Z'],
            machineType: 'mealy',
            encoding: 'binary',
            inputValues: { X: 0 },
            viewMode: 'diagram',
          },
        },
      })
    )
  }, id)
  await page.goto(path(id, 'fsm'))
  await page.getByRole('button', { name: 'Symmetrical Layout' }).click()
  await page.getByRole('button', { name: 'ASM Chart', exact: true }).click()
  const chart = page.locator('#fsm-asm-canvas')
  await expect(chart.locator('.react-flow__edge-path')).toHaveCount(4)
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  await expect(chart.locator('.react-flow__edge-path')).toHaveCount(4)
  await expect
    .poll(async () => {
      const pane = await chart.boundingBox()
      const node = await chart
        .locator('.react-flow__node')
        .first()
        .boundingBox()
      return Boolean(
        pane &&
        node &&
        node.x > pane.x &&
        node.x + node.width < pane.x + pane.width &&
        node.width > 110
      )
    })
    .toBe(true)
  await page.screenshot({ path: test.info().outputPath('fsm-split.png') })
  expect(errors).toEqual([])
})

test('FSM applies the theme to both canvases and the state table in the same frame', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('klyro-theme'))
      localStorage.setItem('klyro-theme', 'light')
  })
  await page.goto(path(randomUUID(), 'fsm'))
  await page
    .getByLabel('Preset', { exact: true })
    .selectOption({ label: "Sequence Detector '101' (Mealy)" })
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  await page
    .locator('#fsm-asm-canvas .react-flow__node-asmState')
    .first()
    .waitFor()
  await page.getByRole('button', { name: 'Editor settings' }).click()

  async function verifyTheme(
    buttonName: string,
    theme: string,
    surface: string,
    label: string
  ) {
    const frames = await page
      .getByRole('button', { name: buttonName, exact: true })
      .evaluate(async (button) => {
        const selectors = [
          '.fsm-state-node',
          '.fsm-state-table',
          '#fsm-asm-canvas .react-flow__node-asmState > div',
          '.fsm-transition-label',
        ]
        const sample = () => ({
          theme: document.documentElement.dataset.theme,
          backgrounds: selectors.map(
            (selector) =>
              getComputedStyle(document.querySelector(selector)!)
                .backgroundColor
          ),
        })
        const toggle = button as HTMLButtonElement
        toggle.click()
        const immediate = sample()
        const firstFrame = await new Promise<ReturnType<typeof sample>>(
          (resolve) => requestAnimationFrame(() => resolve(sample()))
        )
        return [immediate, firstFrame]
      })
    const expected = { theme, backgrounds: [surface, surface, surface, label] }
    expect(frames).toEqual([expected, expected])
  }

  await verifyTheme('Dark', 'dark', 'rgb(26, 26, 26)', 'rgb(20, 30, 56)')
  await verifyTheme(
    'Light',
    'light',
    'rgb(245, 246, 250)',
    'rgb(238, 242, 255)'
  )
  await verifyTheme('Dark', 'dark', 'rgb(26, 26, 26)', 'rgb(20, 30, 56)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('light split view shows one readable X decision per state in an up/down FSM', async ({
  page,
}) => {
  const id = randomUUID()
  await page.setViewportSize({ width: 1920, height: 954 })
  await page.addInitScript((projectId) => {
    localStorage.setItem('klyro-theme', 'light')
    const states = Array.from({ length: 4 }, (_, index) => ({
      id: `s${index}`,
      name: `S${index}`,
      isInitial: index === 0,
      mooreOutputs: {},
      x: [332, 492, 332, 172][index],
      y: [52, 212, 372, 212][index],
    }))
    const transitions = states.flatMap((state, index) =>
      [index % 2, 1 - (index % 2)].map((value) => ({
        id: `${state.id}-${value}`,
        fromState: state.id,
        toState: `s${(index + (value ? 1 : 3)) % 4}`,
        condition: `X=${value}`,
        mealyOutputs: {},
      }))
    )
    localStorage.setItem(
      `klyro-draft-v1:guest:${projectId}`,
      JSON.stringify({
        fsm: {
          base: null,
          value: {
            states,
            transitions,
            inputs: ['X'],
            outputs: ['Z'],
            machineType: 'mealy',
            encoding: 'binary',
            inputValues: { X: 0 },
            viewMode: 'split',
          },
        },
      })
    )
  }, id)
  await page.goto(path(id, 'fsm'))
  const chart = page.locator('#fsm-asm-canvas')
  const decisions = chart.locator('.react-flow__node-asmDecision')
  await expect(decisions).toHaveText(['X', 'X', 'X', 'X'])
  await expect(chart.locator('.react-flow__edge-path')).toHaveCount(12)
  await expect
    .poll(async () => {
      const pane = await chart.boundingBox()
      const last = await decisions.last().boundingBox()
      return Boolean(
        pane &&
        last &&
        last.width >= 99 &&
        last.y + last.height <= pane.y + pane.height
      )
    })
    .toBe(true)
  await page.screenshot({ path: test.info().outputPath('asm-light-split.png') })
})

test('imports an FSM into registered PLD, pulses it, and places it on Board', async ({
  page,
}) => {
  const id = randomUUID()
  await page.goto(path(id, 'fsm'))
  await page
    .getByLabel('Preset', { exact: true })
    .selectOption({ label: "Sequence Detector '101' (Mealy)" })
  await page.getByRole('button', { name: 'PLD', exact: true }).click()
  await page.getByRole('button', { name: 'Preview FSM import' }).click()
  await expect(page.getByText(/FSM program fits/)).toBeVisible()
  await page.getByRole('button', { name: 'Apply import' }).click()
  await page.getByRole('button', { name: 'X=0', exact: true }).click()
  await page.getByRole('button', { name: 'Pulse clock', exact: true }).click()
  const clock = page.getByRole('button', { name: 'Pulse clock', exact: true })
  const trace = page.getByRole('list', { name: 'Clock trace' })
  await expect(trace).toBeVisible()
  await page.getByRole('button', { name: 'X=1', exact: true }).click()
  await clock.click()
  await page.getByRole('button', { name: 'X=0', exact: true }).click()
  await clock.click()
  await expect(trace.getByRole('listitem').last()).toHaveText(/1 → [01]{2}1/)
  await page.getByRole('button', { name: 'Place on Board' }).click()
  await page.waitForURL(`**/editor/${id}`)
  await expect
    .poll(() =>
      page.evaluate((project) => {
        const session = sessionStorage.getItem('klyro-editor-session')
        const board = JSON.parse(
          localStorage.getItem(`klyro-draft-v1:guest:${project}:${session}`) ??
            '{}'
        ).board
        return board?.value.icSlots[0]?.icDefinition?.pldProgram?.device
      }, id)
    )
    .toBe('registered')
})

test('opens a prewired sequential lab and records a real counter pulse', async ({
  page,
}) => {
  await page.goto(`/editor/${randomUUID()}`)
  await page.getByText('Sequential labs', { exact: true }).click()
  await page.getByLabel('Sequential lab').selectOption('counter')
  await page.getByRole('button', { name: 'Open in new project' }).click()
  await page.waitForURL('**?lab=counter')
  await expect(page.getByText(/OUT-3 through OUT-0 count/)).toBeVisible()
  await expect(page.getByTitle('Pin 0: 0', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pulse clock', exact: true }).click()
  await expect(page.getByTitle('Pin 0: 1', { exact: true })).toBeVisible()
})

for (const removal of ['Properties panel', 'Canvas Delete mode'] as const) {
  test(`Board removes only the IC and its attached wires from ${removal}`, async ({
    page,
  }) => {
    const project = await openDFlipFlopLab(page)
    const canvas = page.locator('.canvas-container')
    const chip = canvas.locator('.react-flow__node[data-id="ic-chip-1"]')
    const edges = canvas.locator('.react-flow__edge')
    await expect(edges).toHaveCount(7)
    await canvas.locator('.react-flow__controls-fitview').click()

    await page.keyboard.press('w')
    const vcc = canvas.locator(
      '[data-nodeid="main-output-panel"][data-handleid="pin-VCC"]'
    )
    const indicator = canvas.locator(
      '[data-nodeid="main-output-panel"][data-handleid="pin-15"]'
    )
    await vcc.dragTo(indicator)
    const unrelatedId =
      'xy-edge__main-output-panel-pin-VCC-main-output-panel-pin-15'
    const unrelated = canvas.locator(
      `.react-flow__edge[data-id="${unrelatedId}"]`
    )
    await expect(unrelated).toBeAttached()
    await expect(edges).toHaveCount(8)

    if (removal === 'Properties panel') {
      await page.keyboard.press('v')
      await chip.getByText('74LS74', { exact: true }).click()
      const properties = page.locator('aside').last()
      await properties.getByRole('button').click()
      await properties
        .getByRole('button', { name: 'Remove', exact: true })
        .click()
      await expect(properties.getByText('No component selected')).toBeVisible()
    } else {
      await page.keyboard.press('d')
      await chip.getByText('74LS74', { exact: true }).click()
    }
    await expect(chip.getByText('IC BASE 1', { exact: true })).toBeVisible()
    await expect.poll(() => draftWireIds(page, project)).toEqual([unrelatedId])
    await expect(edges).toHaveCount(1)
    await expect(unrelated).toBeAttached()
  })
}

test('Board history cannot restore wires after removing an IC or resetting the Board', async ({
  page,
}) => {
  const project = await openDFlipFlopLab(page)
  const canvas = page.locator('.canvas-container')
  const chip = canvas.locator('.react-flow__node[data-id="ic-chip-1"]')
  const edges = canvas.locator('.react-flow__edge')
  await expect(edges).toHaveCount(7)
  await page.keyboard.press('d')
  await chip.getByText('74LS74', { exact: true }).click()
  await expect(chip.getByText('IC BASE 1', { exact: true })).toBeVisible()

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => draftWireIds(page, project)).toEqual([])
  await page.keyboard.press('ControlOrMeta+y')
  await expect.poll(() => draftWireIds(page, project)).toEqual([])

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset lab', exact: true }).click()
  await expect(edges).toHaveCount(7)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(edges).toHaveCount(7)
  await page
    .getByTitle('Reset Board — clears all ICs, wires, and inputs')
    .click()
  await expect(chip.getByText('IC BASE 1', { exact: true })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => draftWireIds(page, project)).toEqual([])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => draftWireIds(page, project)).toEqual([])
  await expect(edges).toHaveCount(0)
})

test('Board keyboard shortcuts undo and redo live wire edits', async ({
  page,
}) => {
  const project = await openDFlipFlopLab(page)
  const canvas = page.locator('.canvas-container')
  await expect(canvas.locator('.react-flow__edge')).toHaveCount(7)
  await canvas.locator('.react-flow__controls-fitview').click()

  const connect = async (
    sourcePin: string,
    chip: string,
    targetPin: string
  ) => {
    await page.keyboard.press('w')
    const source = canvas.locator(
      `[data-nodeid="main-input-clock-panel"][data-handleid="${sourcePin}"]`
    )
    const target = canvas.locator(
      `[data-nodeid="${chip}"][data-handleid="${targetPin}"]`
    )
    await source.dragTo(target)
    const id = `xy-edge__main-input-clock-panel-${sourcePin}-${chip}-${targetPin}`
    const edge = canvas.locator(`.react-flow__edge[data-id="${id}"]`)
    await expect(edge).toBeAttached()
    return { id, edge }
  }

  const installed = await connect('input-15', 'ic-chip-1', 'pin-12')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(installed.edge).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(installed.edge).toBeAttached()

  const prewired = await connect('input-14', 'ic-chip-2', 'pin-1')
  const anchor = await prewired.edge.locator('path[id]').evaluate((element) => {
    const path = element as SVGPathElement
    const point = path.getPointAtLength(path.getTotalLength() - 10)
    const screen = point.matrixTransform(path.getScreenCTM()!)
    return { x: screen.x, y: screen.y }
  })
  await page.keyboard.press('d')
  await page.mouse.click(anchor.x, anchor.y)
  await expect(prewired.edge).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => draftWireIds(page, project)).toContain(prewired.id)
  await expect(prewired.edge).toBeAttached()
  await expect(installed.edge).toBeAttached()
  await page.keyboard.press('ControlOrMeta+y')
  await expect(prewired.edge).toHaveCount(0)
  await expect(installed.edge).toBeAttached()
})

test('Board panel controls stay inside and wire handles stay aligned', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openDFlipFlopLab(page)
  const flow = page.locator('.canvas-container .react-flow')
  const canvasClipping = () =>
    flow.evaluate((element) => {
      const canvas = element.getBoundingClientRect()
      const panels = element.querySelectorAll(
        '[data-id="main-input-clock-panel"], [data-id="main-output-panel"]'
      )
      return Math.max(
        ...Array.from(panels, (panel) => {
          const bounds = panel.getBoundingClientRect()
          return Math.max(
            canvas.left - bounds.left,
            bounds.right - canvas.right,
            canvas.top - bounds.top,
            bounds.bottom - canvas.bottom
          )
        })
      )
    })
  // Reload to exercise the initial fit with the lab already expanded.
  await page.reload()
  await expect(
    flow.locator('.react-flow__handle[data-handleid="input-15"]')
  ).toBeVisible()
  await expect.poll(canvasClipping).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addStyleTag({ content: 'html { font-size: 24px; }' })
  await page.locator('.react-flow__controls-fitview').click()
  await expect.poll(canvasClipping).toBeLessThanOrEqual(1)
  await page.keyboard.press('w')
  await expect(page.locator('.tool-wire')).toBeVisible()

  for (const [id, dock, pinCount] of [
    ['main-input-clock-panel', 'top', 21],
    ['main-output-panel', 'bottom', 17],
  ] as const) {
    const panel = page.locator(`.react-flow__node[data-id="${id}"] > div`)
    await expect(panel.locator('.react-flow__handle')).toHaveCount(pinCount)
    const geometry = await panel.evaluate((element, edge) => {
      const panel = element.getBoundingClientRect()
      const overflow = [...element.querySelectorAll('div, span, button')].map(
        (control) => {
          const bounds = control.getBoundingClientRect()
          return Math.max(
            panel.left - bounds.left,
            bounds.right - panel.right,
            panel.top - bounds.top,
            bounds.bottom - panel.bottom
          )
        }
      )
      const offsets = [...element.querySelectorAll('.react-flow__handle')].map(
        (handle) => {
          const bounds = handle.getBoundingClientRect()
          return Math.abs(bounds[edge] - panel[edge])
        }
      )
      return {
        overflow: Math.max(...overflow),
        handleOffset: Math.max(...offsets),
      }
    }, dock)
    expect(geometry.overflow).toBeLessThanOrEqual(1)
    expect(geometry.handleOffset).toBeLessThanOrEqual(1)
  }

  const clockCaption = page.getByText('CLOCK SECTION', { exact: true })
  const selectedClock = page.getByTitle('Frequency: 1 Hz (Active / Selected)')
  const captionBounds = (await clockCaption.boundingBox())!
  const selectedClockBounds = (await selectedClock.boundingBox())!
  expect(selectedClockBounds.y + selectedClockBounds.height).toBeLessThan(
    captionBounds.y
  )
  const canvasBounds = (await flow.boundingBox())!
  const hintBounds = (await page.locator('.canvas-hint').boundingBox())!
  expect(hintBounds.y).toBeGreaterThanOrEqual(
    canvasBounds.y + canvasBounds.height - 1
  )
  await page.locator('.canvas-container').screenshot({
    path: test.info().outputPath('board-panel-layout.png'),
  })

  for (const [node, pin] of [
    ['main-input-clock-panel', 'input-15'],
    ['main-input-clock-panel', 'clock-0.5'],
    ['main-output-panel', 'pin-15'],
  ]) {
    const handle = page.locator(
      `[data-nodeid="${node}"][data-handleid="${pin}"]`
    )
    const before = await handle.boundingBox()
    await handle.hover()
    expect(await handle.boundingBox()).toEqual(before)
  }

  const source = page.locator(
    '[data-nodeid="main-input-clock-panel"][data-handleid="input-15"]'
  )
  const target = page.locator(
    '[data-nodeid="ic-chip-1"][data-handleid="pin-12"]'
  )
  const sourceBounds = (await source.boundingBox())!
  const targetBounds = (await target.boundingBox())!
  await page.mouse.move(
    sourceBounds.x + sourceBounds.width / 2,
    sourceBounds.y + sourceBounds.height / 2
  )
  await page.mouse.down()
  await page.mouse.move(
    targetBounds.x + targetBounds.width / 2,
    targetBounds.y + targetBounds.height / 2,
    { steps: 8 }
  )
  const connectionPreview = flow.locator('.react-flow__connection-path')
  await expect(connectionPreview).toHaveCSS('stroke-width', '3px')
  await page.mouse.up()
  await expect(connectionPreview).toHaveCount(0)
  await expect(
    page.locator(
      '.react-flow__edge[data-id="xy-edge__main-input-clock-panel-input-15-ic-chip-1-pin-12"]'
    )
  ).toBeAttached()
})

test('Board keeps a densely wired four-IC adder connected and working', async ({
  page,
}) => {
  const id = randomUUID()
  const input = 'main-input-clock-panel'
  const output = 'main-output-panel'
  const edges: {
    id: string
    source: string
    sourceHandle: string
    target: string
    targetHandle: string
  }[] = []
  const connect = (
    source: string,
    sourceHandle: string,
    target: string,
    targetHandle: string
  ) =>
    edges.push({
      id: `adder-wire-${edges.length}`,
      source,
      sourceHandle,
      target,
      targetHandle,
    })

  // Two 8-bit adders share their operands, feeding separate halves of the output panel.
  const icSlots = Array.from({ length: 4 }, (_, index) => {
    const chip = `ic-chip-${index + 1}`
    const highNibble = index % 2 === 1
    const inputOffset = highNibble ? 4 : 0
    connect(output, 'pin-VCC', chip, 'pin-5')
    connect(input, 'input-gnd', chip, 'pin-13')
    if (highNibble) {
      connect(`ic-chip-${index}`, 'pin-15', chip, 'pin-12')
    } else {
      connect(input, 'input-gnd', chip, 'pin-12')
    }
    for (let bit = 0; bit < 4; bit++) {
      connect(
        input,
        `input-${inputOffset + bit}`,
        chip,
        `pin-${[10, 8, 3, 1][bit]}`
      )
      connect(
        input,
        `input-${8 + inputOffset + bit}`,
        chip,
        `pin-${[11, 7, 4, 16][bit]}`
      )
      connect(
        chip,
        `pin-${[9, 6, 2, 14][bit]}`,
        output,
        `pin-${index * 4 + bit}`
      )
    }
    return {
      slotId: `slot-${index + 1}`,
      icDefinition: {
        partNumber: '74LS83',
        name: '4-Bit Binary Adder',
        packageType: 'DIP16',
        family: 'LSTTL',
        delay: 24,
        vcc: 5,
        gnd: 13,
      },
    }
  })
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.addInitScript(
    ({ id, icSlots, edges }) => {
      localStorage.setItem(
        `klyro-draft-v1:guest:${id}`,
        JSON.stringify({
          board: {
            base: null,
            value: {
              version: '0.1.0',
              icSlots,
              edges,
              inputStates: {
                '0': true,
                '1': true,
                '2': true,
                '3': true,
                '8': true,
              },
              isPowerOn: true,
            },
          },
        })
      )
    },
    { id, icSlots, edges }
  )
  await page.goto(path(id, 'board'))
  const canvas = page.locator('.canvas-container')
  const paths = canvas.locator('.react-flow__edge-signal path[id]')
  await expect(paths).toHaveCount(edges.length)
  await expect(page.getByTitle('Pin 4: 1', { exact: true })).toBeVisible()
  await expect(page.getByTitle('Pin 12: 1', { exact: true })).toBeVisible()
  await canvas.locator('.react-flow__controls-fitview').click()

  await expect
    .poll(() =>
      canvas.evaluate((element, edges) => {
        const anchorDistance = (point: DOMPoint, node: string, pin: string) => {
          const handle = element.querySelector<HTMLElement>(
            `[data-nodeid="${node}"][data-handleid="${pin}"]`
          )!
          const rect = handle.getBoundingClientRect()
          const side = handle.dataset.handlepos
          const x =
            side === 'left'
              ? rect.left
              : side === 'right'
                ? rect.right
                : rect.left + rect.width / 2
          const y =
            side === 'top'
              ? rect.top
              : side === 'bottom'
                ? rect.bottom
                : rect.top + rect.height / 2
          return Math.hypot(point.x - x, point.y - y)
        }
        return Math.max(
          ...edges.map((edge) => {
            const path = element.querySelector<SVGPathElement>(
              `path#${edge.id}`
            )!
            const screen = path.getScreenCTM()!
            return Math.max(
              anchorDistance(
                path.getPointAtLength(0).matrixTransform(screen),
                edge.source,
                edge.sourceHandle
              ),
              anchorDistance(
                path
                  .getPointAtLength(path.getTotalLength())
                  .matrixTransform(screen),
                edge.target,
                edge.targetHandle
              )
            )
          })
        )
      }, edges)
    )
    .toBeLessThanOrEqual(1)
  await page.mouse.move(0, 0)
  await canvas.screenshot({
    path: test.info().outputPath('dense-adder-routing.png'),
  })

  const routes = () =>
    paths.evaluateAll((paths) =>
      Object.fromEntries(paths.map((path) => [path.id, path.getAttribute('d')]))
    )
  const before = await routes()
  await canvas
    .locator('[data-nodeid="main-input-clock-panel"][data-handleid="input-0"]')
    .locator('..')
    .locator('.cursor-pointer')
    .click()
  await expect(page.getByTitle('Pin 4: 0', { exact: true })).toBeVisible()
  await expect(page.getByTitle('Pin 12: 0', { exact: true })).toBeVisible()
  await expect(page.getByTitle('Pin 3: 1', { exact: true })).toBeVisible()
  await expect(page.getByTitle('Pin 11: 1', { exact: true })).toBeVisible()
  const after = await routes()
  expect(
    edges.filter(({ id }) => before[id] !== after[id]).map(({ id }) => id)
  ).toEqual([])
})

test.describe('local Supabase integration', () => {
  test.skip(
    process.env.KLYRO_TEST_SUPABASE !== '1',
    'Requires the local Supabase stack.'
  )

  test('saves and reloads sections, merges different modules and detects same-module conflicts', async ({
    page,
    context,
  }) => {
    const { user, client, server } = await createUser(context)
    const id = await createProject(client, user.id)
    try {
      const staleWrite = await client.patch(
        `/rest/v1/circuits?project_id=eq.${id}`,
        { data: { board_state: {} } }
      )
      expect(staleWrite.status()).toBe(403)
      const rename = await client.patch(
        `/rest/v1/circuits?project_id=eq.${id}`,
        { data: { name: 'Renamed fixture' } }
      )
      expect(rename.ok()).toBe(true)
      const second = await context.newPage()
      await page.goto(path(id, 'k-map-visualiser'))
      await second.goto(path(id, 'fsm'))
      await page.getByLabel('Load SOP').waitFor()
      await second.getByRole('button', { name: 'Add State' }).waitFor()
      await setSop(page, 'AB')
      await second.getByRole('button', { name: 'Add State' }).click()
      const results = await Promise.all([saveModule(page), saveModule(second)])
      expect(results).toEqual([{ status: 'saved' }, { status: 'saved' }])

      await second.reload()
      await expect(second.locator('.react-flow__node')).toHaveCount(1)
      await second.getByRole('button', { name: 'K-Map Visualiser' }).click()
      await expect(
        second.getByText('AB', { exact: true }).first()
      ).toBeVisible()
      await setSop(page, 'A')
      expect(await saveModule(page)).toEqual({ status: 'saved' })
      await setSop(second, 'B')
      expect(await saveModule(second)).toMatchObject({ status: 'conflict' })
      await expect(
        second.getByText(/Another session changed K-Map/)
      ).toBeVisible()
      await second.reload()
      await expect(second.getByText('B', { exact: true }).first()).toBeVisible()
      const row = await client.get(
        `/rest/v1/circuits?project_id=eq.${id}&select=board_state`
      )
      expect(
        (await row.json())[0].board_state.kmap.cellValues.filter(
          (bit: number) => bit === 1
        )
      ).toHaveLength(8)
      expect(
        (
          await (
            await client.post('/rest/v1/rpc/klyro_save_project_sections', {
              data: { target_project_id: randomUUID(), changes: {} },
            })
          ).json()
        ).status
      ).toBe('missing')
    } finally {
      await server.delete(`/auth/v1/admin/users/${user.id}`)
      await client.dispose()
      await server.dispose()
    }
  })

  test('keeps an offline draft until reconnecting and then syncs it', async ({
    page,
    context,
  }) => {
    const { user, client, server } = await createUser(context)
    const id = await createProject(client, user.id)
    let offline = false
    try {
      await page.route('**/rest/v1/circuits?*', async (route) => {
        if (
          offline &&
          new URL(route.request().url()).searchParams
            .get('select')
            ?.includes('board_state')
        ) {
          await route.fulfill({
            status: 400,
            json: { message: 'Fixture project storage unavailable' },
          })
        } else await route.continue()
      })
      await page.goto(path(id, 'k-map-visualiser'))
      await setSop(page, 'AB')
      offline = true
      await page.reload()
      await page
        .getByRole('button', { name: 'Open local draft', exact: true })
        .click()
      await expect(
        page.getByText('Working from a local draft.', { exact: false })
      ).toBeVisible()
      await expect(page.getByText('AB', { exact: true }).first()).toBeVisible()
      await setSop(page, 'A')
      await save(page)
      await expect(page.getByText('Draft saved in this browser')).toBeVisible()
      offline = false
      await page.getByRole('button', { name: 'Reconnect' }).click()
      await page.getByLabel('Load SOP').waitFor()
      expect(await saveModule(page)).toMatchObject({ status: 'saved' })
      await page.reload()
      await expect(page.getByText('A', { exact: true }).first()).toBeVisible()
    } finally {
      await server.delete(`/auth/v1/admin/users/${user.id}`)
      await client.dispose()
      await server.dispose()
    }
  })

  test('deletes owned Storage objects, project rows, and the account through the app', async ({
    page,
    context,
  }) => {
    const { user, client, server } = await createUser(context)
    const id = await createProject(client, user.id)
    const object = `/storage/v1/object/avatars/${user.id}/test.png`
    try {
      const uploaded = await client.post(object, {
        data: Buffer.from([137, 80, 78, 71]),
        headers: { 'Content-Type': 'image/png' },
      })
      expect(uploaded.ok()).toBe(true)
      await page.goto(path(id, 'board'))
      const deletion = await page.request.post('/api/account/delete')
      expect(deletion.ok()).toBe(true)
      const remaining = await server.get(
        `/rest/v1/circuits?project_id=eq.${id}`
      )
      expect(await remaining.json()).toEqual([])
      expect(
        (await server.get(`/auth/v1/admin/users/${user.id}`)).status()
      ).toBe(404)
      expect((await server.get(object)).ok()).toBe(false)
    } finally {
      await server.delete(object)
      await server.delete(`/auth/v1/admin/users/${user.id}`)
      await client.dispose()
      await server.dispose()
    }
  })
})
