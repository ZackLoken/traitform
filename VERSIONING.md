# Versioning

The four packages under `packages/` (`traitform-store`, `traitform-annotation`, `traitform-mcp`,
`traitform-web`) share one version number and move together; they are not released independently.
`traitform-mcp` depends on `traitform-store` and `traitform-annotation`, and `traitform-web` depends
on `traitform-mcp`, inside one repository with no compatibility matrix between separately versioned
parts. Each `pyproject.toml` today reads `0.1.0`.

## 0.x means no stability promise on surfaces

While the shared version stays below `1.0.0`, any release may change any surface: an MCP tool's name
or arguments, a web route, a persisted record's shape, a script's CLI. STABILITY.md states plainly
what an adopter can already rely on regardless of the 0.x number (`traitform-annotation`'s declared
public API); everything not named there is free to move in a 0.x release.

## From 1.0, semantic versioning

Once the shared version reaches `1.0.0`, releases follow semantic versioning
(<https://semver.org/>): a breaking change to a stable surface bumps the major version, a
backward-compatible addition bumps the minor version, and a fix bumps the patch version.

## Releases

A tag named `v` and a version (`.github/workflows/release.yml`) gets its GitHub release, whose
source archives are for reading. The pre-release `alpha-0` is a tag of another name, with no
release: the build the alpha users stay on until the redesigned application is released.
