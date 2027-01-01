# Contributing to Klyro

Thank you for your interest in contributing to Klyro.

Klyro is an open-source digital logic simulator designed to make
digital electronics accessible through interactive experimentation.

Contributions are welcome through bug reports, documentation,
testing, accessibility improvements, and code changes.

## Getting started

### Prerequisites

- Node.js 22 or later
- pnpm 9.15.9
- Git
- A local or hosted Supabase project

Node.js 22 is recommended to match the CI environment.

### Local development

1. Fork the repository.
2. Clone your fork.
3. Install dependencies.

```sh
git clone https://github.com/<username>/klyro.git
cd klyro
pnpm install
```

Configure the environment variables described in the
[README](README.md#configure-supabase).

Start the development server:

```sh
pnpm dev
```

The application will be available at http://localhost:3000.

Never commit credentials, environment files, or production data.

## Repository structure

| Directory       | Responsibility                                   |
| --------------- | ------------------------------------------------ |
| `packages/core` | Digital logic simulation and shared algorithms   |
| `packages/web`  | Web application and editor                       |
| `supabase`      | Database configuration and migrations            |
| `e2e`           | End-to-end browser tests                         |
| `.github`       | Repository automation and contribution templates |

## Reporting issues

Search existing issues before opening a new one.

When reporting a bug, include:

- Steps to reproduce the problem
- Expected behavior
- Actual behavior
- Browser and operating system
- Screenshots or recordings, where applicable

For circuit simulation issues, include the IC part numbers,
pin connections, input values, and expected outputs.

For Boolean logic issues, include the expression or truth table.

## Development workflow

1. Open or identify an issue.
2. Discuss substantial changes before implementation.
3. Create a branch from `dev`.
4. Implement the change.
5. Add or update relevant tests.
6. Run the required checks.
7. Open a pull request against `dev` referencing the issue.

Keep each pull request focused on a single concern.

## Releases

Record notable changes under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
For a release, bump the versions in `package.json`, `packages/core/package.json`,
and `packages/web/package.json` together. Use a patch bump for fixes and a minor
bump for new features. Move the unreleased notes under the new version and
release date in the `dev` → `main` release PR. After it merges and production
deploys successfully, tag the release commit on `main` as `v<version>`.

## Branch naming

Use the following convention:

```text
<type>/<issue-number>-<short-description>
```

Examples:

```text
feat/42-add-counter-component
fix/43-correct-clock-transition
refactor/44-extract-board-simulation
docs/45-update-installation-guide
test/46-cover-boolean-minimization
chore/47-update-dependencies
```

## Commit messages

Klyro follows Conventional Commits.

```text
<type>(<optional-scope>): <description>
```

| Type       | Purpose                  |
| ---------- | ------------------------ |
| `feat`     | New functionality        |
| `fix`      | Bug fixes                |
| `refactor` | Internal restructuring   |
| `docs`     | Documentation            |
| `test`     | Tests                    |
| `chore`    | Maintenance              |
| `ci`       | Continuous integration   |
| `perf`     | Performance improvements |
| `style`    | Formatting               |

Examples:

```text
fix(board): prevent duplicate wire connections
refactor(core): simplify signal resolution
test(kmap): cover constant expressions
docs: update local development instructions
```

Use concise, imperative descriptions.

See [Conventional Commits](https://www.conventionalcommits.org/)
for additional details.

## Coding guidelines

- Use TypeScript with strict type checking.
- Avoid introducing `any` unless justified.
- Prefer descriptive names and focused functions.
- Keep simulation algorithms independent of UI frameworks.
- Keep React components focused on presentation and interaction.
- Avoid duplicating existing functionality.
- Explain non-obvious implementation decisions in comments.
- Avoid unrelated changes in a pull request.

## Testing

Run the following checks from the repository root:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For changes affecting the web application, install Chromium
and run the browser tests:

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

See the [web development guide](packages/web/README.md)
for Supabase integration testing instructions.

Bug fixes should include a regression test where practical.

Changes to simulation behavior should include tests covering
the relevant truth tables, signal states, or clock transitions.

### Formatting

Klyro uses Prettier for consistent code formatting.

Format the repository:

```sh
pnpm format
```

Check formatting without modifying files:

```sh
pnpm format:check
```

## Pull requests

A pull request should:

- Reference the related issue using `Closes #<number>`.
- Explain the motivation and implementation.
- Describe how the change was verified.
- Include screenshots for visible UI changes.
- Document breaking changes or migration requirements.
- Update relevant documentation.

All required CI checks must pass before merging.

## License

By contributing to Klyro, you agree that your contributions
will be distributed under the
[GNU Affero General Public License v3.0](LICENSE).
