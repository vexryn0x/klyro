# Klyro architecture

Klyro is a pnpm workspace with a headless TypeScript engine and a Next.js web
app. The web app imports the engine through `@klyro/core`; core does not depend on
the web app, React, or Supabase.

- [`packages/core`](../packages/core) owns IC definitions, net resolution,
  four-state Board simulation, and PLD evaluation.
  [`src/index.ts`](../packages/core/src/index.ts) defines the package exports.
- [`packages/web`](../packages/web) owns routes, editor UI, Zustand stores,
  React Flow adapters, and Supabase access. K-Map minimization, FSM state tables,
  and circuit synthesis currently live in [`lib`](../packages/web/lib).
- [`supabase/migrations`](../supabase/migrations) defines the database schema,
  ownership policies, and functions used by the web app.

## Board simulation

1. The [editor route](../packages/web/app/editor/%5BprojectId%5D/page.tsx) selects
   Board, K-Map, FSM, or PLD. On Board,
   [`EditorCanvas`](../packages/web/components/editor/EditorCanvas.tsx) reads
   placed ICs, switches, clock levels, and wires from the Zustand stores.
2. The canvas calls the web
   [simulation adapter](../packages/web/lib/simulationEngine.ts), which passes
   the circuit inputs and previous simulation state to core's
   [`stepBoardSimulation`](../packages/core/src/components/ttl/simulationEngine.ts).
3. Core resolves nets and evaluates the ICs before returning pin and wire
   values, chip state, diagnostics, and transitions. Core distinguishes `0`,
   `1`, `X` (unknown), and `Z` (floating). The adapter maps those values to the
   web signal representation, and the canvas updates the wire display, outputs,
   and waveform history.

For a simulation correctness bug, start with a small circuit in the
[core tests](../packages/core/test). For an issue in how the editor hands off
state or renders the result, start at the web adapter or an
[editor browser test](../e2e/editor.spec.ts).

## Project saves and drafts

1. [`ProjectSync`](../packages/web/components/editor/ProjectSync.tsx) restores
   the workspace and watches the Board, K-Map, FSM, and PLD stores. The
   [Board serializer](../packages/web/lib/boardStateSerializer.ts) saves IC
   assignments, wire endpoints, switches, and power. It leaves out transient
   data such as live signals and waveform samples.
2. [`projectState.ts`](../packages/web/lib/projectState.ts) stores browser
   drafts by account (or guest), project, and tab. A signed-in save sends only
   changed sections to Supabase via
   [`circuitService.ts`](../packages/web/lib/circuitService.ts).
3. The [`klyro_save_project_sections` database function](../supabase/migrations/20261206000100_save_project_sections.sql)
   checks ownership and compares each changed section with its expected base
   under a row lock. Edits to different sections can merge. A conflicting edit
   to the same section leaves the local draft available for recovery.

When changing persistence, check guest drafts, signed-in saves, concurrent
edits, and compatibility with older project data. See the
[web development scripts](../packages/web/README.md#development-scripts) for
local Supabase and Playwright commands.
