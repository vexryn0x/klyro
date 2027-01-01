# Klyro refactor roadmap

This is the agreed plan for the repository refactor and its release. Milestones
1 and 2 are complete. Continue with Architecture & Modularization, then Editor &
Application Refactoring, then Quality & Release.

This file tracks the milestones. GitHub issues are optional and can reference
the roadmap ID in their description; GitHub assigns its own issue numbers.

## Milestone 1 — Repository Foundation · Complete

**Goal:** Establish a consistent development and contribution workflow across the
monorepo.

| GitHub issue                                     | Completed work                        |
| ------------------------------------------------ | ------------------------------------- |
| [#1](https://github.com/vexryn0x/klyro/issues/1) | Contribution guide and workflow       |
| [#2](https://github.com/vexryn0x/klyro/issues/2) | Issue forms and pull request template |
| [#3](https://github.com/vexryn0x/klyro/issues/3) | Shared ESLint configuration           |
| [#4](https://github.com/vexryn0x/klyro/issues/4) | Prettier configuration and formatting |
| [#5](https://github.com/vexryn0x/klyro/issues/5) | Dependency audit and cleanup          |

Delivered through [PR #21](https://github.com/vexryn0x/klyro/pull/21).

## Milestone 2 — Reliability & Regression Testing · Complete

**Goal:** Fix reproducible Board problems and protect the fixes with regression
tests.

| GitHub issue                                       | Completed work                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| [#22](https://github.com/vexryn0x/klyro/issues/22) | Align Board pins and controls; make the wire preview easier to see    |
| [#23](https://github.com/vexryn0x/klyro/issues/23) | Reduce wire congestion in densely wired circuits                      |
| [#24](https://github.com/vexryn0x/klyro/issues/24) | Remove an IC's attached wires from either deletion path               |
| [#25](https://github.com/vexryn0x/klyro/issues/25) | Preserve ordinary wire undo and redo without restoring orphaned wires |

Delivered through [PR #30](https://github.com/vexryn0x/klyro/pull/30).

## Milestone 3 — Architecture & Modularization

**Goal:** Make Klyro's simulation and digital logic functionality independently
reusable.

| Roadmap ID | Planned issue                                                       | Priority |
| ---------- | ------------------------------------------------------------------- | -------- |
| 17         | Define and enforce dependency boundaries between core and web       | High     |
| 18         | Extract shared Boolean minimization algorithms into `@klyro/core`   | High     |
| 19         | Decouple circuit synthesis from React Flow and presentation logic   | High     |
| 20         | Extract FSM computation and state-table generation into core        | High     |
| 21         | Modularize the TTL component catalog by component category          | Medium   |
| 22         | Consolidate shared Board types and eliminate duplicated definitions | High     |
| 23         | Introduce runtime validation for persisted project schemas          | High     |
| 24         | Document and review the public API surface of `@klyro/core`         | Medium   |

Start with **17**, the package boundary check:

- `packages/core` can use its own modules and headless dependencies. It cannot
  import web code or UI dependencies such as React, Next.js, Zustand, or React
  Flow, including through a type-only import.
- `packages/web` can import `@klyro/core` through its public entry point. Deep
  imports into core internals and relative paths that bypass either package's
  boundary fail the check.
- Run the check in the existing CI lint workflow. Verify that representative
  forbidden imports fail and that allowed imports and current tests pass.

With that boundary enforced, move the Boolean minimization code in **18**.

Project file import and export already landed on `dev` in
[PR #31](https://github.com/vexryn0x/klyro/pull/31). Its versioned `.klyro.json`
validation is a starting point for **23**, which also covers cloud saves and
browser drafts, including existing persisted data.

## Milestone 4 — Editor & Application Refactoring

**Goal:** Reduce the number of responsibilities handled by individual components
and stores.

| Roadmap ID | Planned issue                                                          | Priority |
| ---------- | ---------------------------------------------------------------------- | -------- |
| 25         | Extract Board simulation lifecycle from `EditorCanvas`                 | High     |
| 26         | Extract Board keyboard shortcuts and interaction handlers              | Medium   |
| 27         | Consolidate Board operations across IC and wire stores                 | High     |
| 28         | Separate persistent Board state from transient simulation and UI state | High     |
| 29         | Extract workspace snapshot and restoration logic from `ProjectSync`    | High     |
| 30         | Extract autosave and conflict handling from `ProjectSync`              | High     |
| 31         | Separate FSM and K-Map domain computations from Zustand stores         | Medium   |
| 32         | Decompose authentication forms into independent workflows              | Medium   |
| 33         | Split account security settings into focused components                | Medium   |

### Agreed addition — IDE-style project welcome screen

Build the project launcher after **29** and **30** so it can reuse the workspace
and draft flows. **Launch Editor** on the public homepage opens the launcher.
Direct editor links and existing guide links keep working.

- **New Project** creates a fresh project in Board, K-Map, FSM, or PLD.
- **Open File** imports a `.klyro.json` file as a new project and opens the module
  stored in the file. Reuse the existing validation and import flow, including
  error handling and guest support.
- **Recent Projects** lets users search and reopen cloud projects or local
  drafts. Guests can reopen projects from the same browser.
- **Learn** can follow separately and link to the existing prewired labs.

## Milestone 5 — Quality & Release

**Goal:** Verify performance and accessibility, improve maintenance workflows,
and ship the refactor as `v0.6.0`.

| Roadmap ID | Planned issue                                                        | Priority |
| ---------- | -------------------------------------------------------------------- | -------- |
| 34         | Profile Board rendering and reduce unnecessary Zustand subscriptions | Medium   |
| 35         | Establish production bundle-size and performance baselines           | Medium   |
| 36         | Audit keyboard navigation and accessibility across editor modules    | High     |
| 37         | Standardize error handling and user-facing error messages            | Medium   |
| 38         | Configure automated dependency updates and security reporting        | Medium   |
| 39         | Document how to implement and test a new IC component                | Medium   |
| 40         | Prepare `v0.6.0` release notes and maintainer release checklist      | High     |

Include the project launcher in the keyboard and accessibility audit. Qodana
is out of scope.

## Release workflow and next steps

Issue pull requests target `dev`; release pull requests promote `dev` to `main`.
Collect changes in the **Unreleased** changelog section. Keep root, core, and
web package versions synchronized. Tag the exact `main` commit only after CI and
the production deployment pass.

1. Hold the existing [`v0.6.0` release PR #33](https://github.com/vexryn0x/klyro/pull/33).
   It was opened before the roadmap was reconciled. Return the dated `0.6.0`
   changelog notes to **Unreleased** on `dev` and finalize them under **40**.
2. Implement **17** from the latest `dev`, verify that the dependency check
   rejects violations, and merge the PR into `dev`. Continue with **18**.
