# renovate-config

Shared Renovate presets for valo.media repositories.

## Usage

Add `renovate.json` to a repository:

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>valomedia/renovate-config"]
}
```

This repository is public because public repositories using the hosted Renovate GitHub App cannot reliably extend presets from private repositories.

## Default policy

- Use Renovate recommended defaults.
- Show the Dependency Dashboard.
- Use semantic commit messages for Renovate branches.
- Run weekly lockfile maintenance before 06:00 Europe/Berlin on Mondays.
- Require dashboard approval for major updates and pre-1.0 packages.
- Automerge lockfile-only maintenance and stable patch updates only after required status checks pass.
- Group GitHub Actions updates and npm development dependency updates.

## Android SDK updates

The preset tracks numeric `compileSdk`, `targetSdk`, and `minSdk` assignments
in `app/build.gradle.kts` using [endoflife.date's Android data](https://endoflife.date/android).
`compileSdk` and `targetSdk` update together to the latest API level.
`minSdk` updates separately to the lowest API level
whose released Android OS still receives security updates (`isEol: false`).
Only that minimum is offered, rather than every supported API level,
so a new Android release alone does not raise `minSdk`.
An existing `minSdk` at or above the supported minimum is not lowered.
If there are no eligible releases, no minimum update is proposed.

`minSdk` updates require manual merging because they drop support for older devices.
The support status follows Android Security Bulletins as tracked by endoflife.date,
not individual manufacturers' extended support policies.

## Validation

With Node.js 22.18 or newer:

```sh
npm ci --include=dev
npm test
npx --yes --package renovate renovate-config-validator --strict default.json
```

The tests evaluate the configured JSONata transforms against offline fixtures
and check SDK assignment extraction and update policy.
