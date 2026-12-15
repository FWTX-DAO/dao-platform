# Course sync

Run from a Git checkout with Bun 1.4.4. Each directory under `learn/` holds a course. Its directory name and manifest slug must match. Keep course and lesson slugs stable when editing titles, reordering lessons, or revising a quiz. A retired lesson retains its ID and historical progress. Restoring its slug makes that lesson active again.

```sh
bun run learn:sync
bun run learn:sync --only ai-agents-terminal
bun run learn:sync --only ai-agents-terminal --apply
```

With `DATABASE_URL` configured, the default command reads the live catalog in a read-only transaction. Its report lists the selected courses, lesson counts, source revisions and lesson slugs that would retire. Without a database it prints a content preview. Use a checkout of the intended release for `--apply`. It reads committed content, validates the selected courses before writing, and applies them in one transaction. Staff publication and retirement decisions persist across runs.

## Adding a source

The first course contains original Fort Worth DAO content. Its source revision comes from the Git history of that course, its source declaration, and the repository license.

For a public GitHub import, add an entry to the `sources` array in `learn/sources.yaml`. Use the full commit SHA and the license GitHub detects at that revision. Use `NOASSERTION` if GitHub reports that value or has no license record.

```yaml
- id: dao-repository-guide
  kind: upstream
  repository: https://github.com/FWTX-DAO/dao-platform
  revision: 91c8e836bdb4dd01459db0fc009c85ebeb2d4a0d
  license: MIT
  attribution: Fort Worth DAO
```

Add a `course.yaml` under `learn/dao-repository-guide/` with the metadata you want to present. The new course starts as a draft.

```yaml
slug: dao-repository-guide
title: The DAO repository
summary: Read the platform's setup guide.
source: dao-repository-guide
lessons:
  - slug: setup
    title: Repository setup
    kind: reading
    file: README.md
```

For upstream lessons, `file` is a path in the pinned repository. Reading lessons can mirror Markdown and plain text under MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, CC0-1.0 or CC-BY-4.0. Each mirror includes a source link, attribution and the license and notice text. Inspect the file's origin when authoring the manifest. Use `kind: external` for third-party material or anything that should remain at the source. The sync also links works with unrecognized licenses, additional licensing files in scope, or conflicting inline SPDX declarations. A mismatch between the declared license and GitHub's detection stops the sync for review.

Use the first course's manifest as an example for original Markdown, reviewed labs, and server-graded quizzes. A quiz requires a unique ID for every question, unique choice IDs within each question, a matching correct choice, feedback, and a passing percentage. Keep quiz keys in the server-side course content.
