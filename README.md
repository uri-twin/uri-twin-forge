# @uri-twin/forge

Reviewed digital twin for Git forge accounts and provider selection.

This repository is the Git source of truth for the common GitHub, GitLab,
Gitea/Forgejo and Bitbucket account surface. Provider connectors only observe
their APIs and emit `urirun.forge-account-twin/v1`; they do not own the baseline
or the provider-selection policy.

## Ownership boundary

- `baseline/forge-surface.v1.json` reviews services, resources, capabilities,
  credential handles and URI providers.
- `schemas/forge-account-twin.v1.schema.json` and `proto/forge_twin.proto`
  define the portable observation contract.
- `src/index.mjs` converts account snapshots to safe URI Twin observations,
  composes `uri-twin.map/v1`, and ranks provider instances.
- `urirun-connector-{github,gitlab,gitea,bitbucket}` perform bounded read-only
  API discovery.
- `diagit` stores observations as protobuf events and builds a disposable CQRS
  projection. It may port the deterministic ranking algorithm, but this repo is
  authoritative for its policy.

The twin reads metadata only. It never reads repository contents and never
contains token values. An incomplete or truncated observation receives a score
penalty and remains explicitly visible to the caller.

```bash
npm install
npm test
```
