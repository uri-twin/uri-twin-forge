import assert from "node:assert/strict";
import test from "node:test";

import {forgeBaseline, forgeMap, observedFromAccountTwin, rankForgeProviders} from "../src/index.mjs";

function twin(provider, {selfManaged = false, projects = false, complete = true} = {}) {
  return {
    schema: "urirun.forge-account-twin/v1", provider, instance_id: `${provider}.example.test`,
    subject: {id: "1", username: "tom"}, scopes: [{id: "scope:1", name: "org", kind: "organization"}],
    repositories: [{id: "repo:1", full_name: "org/repo", visibility: "private", features: ["ci"]}],
    capabilities: {ci: true, projects, self_managed: selfManaged},
    collection: {complete, requests: 3, errors: [], truncated: !complete},
    map_hash: `sha256:${"a".repeat(64)}`, observed_at: "2026-08-08T12:00:00Z",
  };
}

test("baseline reviews all four provider connectors", () => {
  const providers = forgeBaseline().capabilities.find((row) => row.id === "forge.account.inventory").provided_by;
  assert.deepEqual(providers.map((row) => row.connector), [
    "urirun-connector-github", "urirun-connector-gitlab", "urirun-connector-gitea", "urirun-connector-bitbucket",
  ]);
});

test("account observation projects only reviewed resource types", () => {
  const observed = observedFromAccountTwin(twin("gitlab", {selfManaged: true}));
  assert.deepEqual(observed.bindings, {forge_provider: "gitlab"});
  assert.deepEqual(observed.resources.map((row) => row.type), ["forge.scope", "forge.repository"]);
  assert.equal(JSON.stringify(observed).includes("token"), false);
});

test("map selects the provider route bound to the observed instance", () => {
  const map = forgeMap({twin: twin("github"), credentials: ["github-api"]});
  const inventory = map.capabilities.find((row) => row.id === "forge.account.inventory");
  assert.equal(inventory.selected_provider.uri, "github://host/account/query/twin");
});

test("ranking names gaps and prefers an eligible self-managed provider", () => {
  const result = rankForgeProviders([
    twin("github"), twin("gitlab", {selfManaged: true, projects: true}),
  ], {requiredFeatures: ["ci", "projects"], visibility: "private", preferSelfManaged: true});
  assert.equal(result.selected.provider, "gitlab");
  assert.deepEqual(result.candidates[1].blockers, ["capability_missing:projects"]);
});

test("incomplete collection remains eligible but scores below a complete map", () => {
  const result = rankForgeProviders([twin("github", {complete: false}), twin("gitea")], {requiredFeatures: ["ci"]});
  assert.equal(result.selected.provider, "gitea");
  assert.equal(result.candidates[1].complete, false);
});
