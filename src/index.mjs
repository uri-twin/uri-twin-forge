import {composeMap, defineCapability, resolveIntent} from "@uri-twin/core/capability";
import baseline from "../baseline/forge-surface.v1.json" with {type: "json"};

export {baseline};

export function forgeBaseline() {
  return {
    ...baseline,
    capabilities: baseline.capabilities.map((entry) => defineCapability({
      id: entry.id, twinFamily: baseline.twin_family, effect: entry.effect,
      transport: entry.transport, status: entry.status || "available", risk: entry.risk,
      requiresCredentials: entry.requires_credentials || [],
      requiresCapabilities: entry.requires_capabilities || [],
      requiresFeatureFlags: entry.requires_feature_flags || [],
      providedBy: entry.provided_by, summary: entry.summary,
    })),
  };
}

export function observedFromAccountTwin(twin) {
  if (twin?.schema !== "urirun.forge-account-twin/v1") throw new Error("forge_account_twin_schema_invalid");
  const provider = String(twin.provider || "");
  const resources = [
    ...(twin.scopes || []).map((row) => ({
      type: "forge.scope", id: String(row.id || ""), service: `${provider}-api`,
      attributes: {name: String(row.name || ""), kind: String(row.kind || ""),
        role: String(row.role || ""), private: Boolean(row.private), parent_id: String(row.parent_id || "")},
    })),
    ...(twin.repositories || []).map((row) => ({
      type: "forge.repository", id: String(row.id || ""), service: `${provider}-api`,
      attributes: {full_name: String(row.full_name || ""), scope_id: String(row.scope_id || ""),
        project_id: String(row.project_id || ""), default_branch: String(row.default_branch || ""),
        visibility: String(row.visibility || ""), archived: Boolean(row.archived), fork: Boolean(row.fork),
        features: (row.features || []).map(String).sort()},
    })),
  ];
  return {
    bindings: {forge_provider: provider},
    feature_flags: Object.fromEntries(Object.entries(twin.capabilities || {}).map(([key, value]) => [key, Boolean(value)])),
    connectors: [`urirun-connector-${provider === "forgejo" ? "gitea" : provider}`],
    routes: [`${provider === "forgejo" ? "gitea" : provider}://host/account/query/twin`],
    resources,
  };
}

export function forgeMap({twin, credentials = [], observedAt}) {
  return composeMap({baseline: forgeBaseline(), observed: observedFromAccountTwin(twin), credentials,
    instanceId: twin.instance_id, observedAt: observedAt || twin.observed_at});
}

export function resolveForgeIntent(map, intent) {
  return resolveIntent(map, intent);
}

export function rankForgeProviders(twins, {requiredFeatures = [], visibility = "", preferSelfManaged = false} = {}) {
  const required = new Set(requiredFeatures.map(String));
  const candidates = twins.map((twin) => {
    if (twin?.schema !== "urirun.forge-account-twin/v1") throw new Error("forge_account_twin_schema_invalid");
    const capabilities = twin.capabilities || {};
    const repositories = twin.repositories || [];
    const missing = [...required].filter((feature) => capabilities[feature] !== true).sort();
    const matching = repositories.filter((row) => !visibility || row.visibility === visibility);
    const blockers = missing.map((feature) => `capability_missing:${feature}`);
    if (visibility && matching.length === 0) blockers.push(`visibility_unavailable:${visibility}`);
    const complete = twin.collection?.complete === true;
    let score = matching.length + (complete ? 20 : 0);
    if (preferSelfManaged && capabilities.self_managed === true) score += 50;
    if (blockers.length) score = -1;
    return {provider: twin.provider, instance_id: twin.instance_id, score, eligible: blockers.length === 0,
      matching_repositories: matching.length, complete, map_hash: twin.map_hash, blockers};
  }).sort((left, right) => Number(right.eligible) - Number(left.eligible) || right.score - left.score ||
    String(left.provider).localeCompare(String(right.provider)) || String(left.instance_id).localeCompare(String(right.instance_id)));
  const selected = candidates.find((row) => row.eligible) || null;
  return {status: selected ? "selected" : "no_match", selected, candidates,
    requirements: {features: [...required].sort(), visibility, prefer_self_managed: Boolean(preferSelfManaged)}};
}
