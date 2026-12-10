/**
 * Graph diff — derive a delta between two graph snapshots by stable item ID.
 * Config-agnostic: the diff keys off IDs only and never hardcodes a role name.
 *
 * Items are matched by component-qualified identity (component + version, when
 * present, then ID); items without a component fall back to bare ID so the
 * single-repo CLI `diff` path is unchanged.
 */
import { HISTORY_RELATION_TYPES, itemIdentity } from "./types.js";
const COMPARED_FIELDS = [
    "title",
    "content",
    "role",
    "status",
    "tags",
    "attributes",
];
// NUL cannot appear in an item ID or component/version name, so it is a safe
// separator for a composite identity key.
/**
 * Component-qualified identity. Items without a component (the single-repo CLI
 * path) keep their bare ID as the key.
 */
function identityKey(item) {
    return itemIdentity(item);
}
function canonicalAttributes(attributes) {
    return JSON.stringify(Object.entries(attributes ?? {}).sort());
}
function fieldsChanged(oldItem, newItem) {
    const changed = [];
    for (const field of COMPARED_FIELDS) {
        if (field === "attributes") {
            if (canonicalAttributes(oldItem.attributes) !==
                canonicalAttributes(newItem.attributes)) {
                changed.push(field);
            }
        }
        else if (field === "tags") {
            if (JSON.stringify(oldItem.tags ?? []) !==
                JSON.stringify(newItem.tags ?? [])) {
                changed.push(field);
            }
        }
        else if (oldItem[field] !== newItem[field]) {
            changed.push(field);
        }
    }
    return changed;
}
function relKey(rel) {
    return `${rel.fromIdentity ?? rel.fromId}|${rel.type}|${rel.targetIdentity ?? rel.targetId}`;
}
/**
 * Core diff over raw item/relationship lists.
 */
function diffData(prevItems, prevRels, nextItems, nextRels) {
    const oldById = new Map(prevItems.map((i) => [identityKey(i), i]));
    const newById = new Map(nextItems.map((i) => [identityKey(i), i]));
    const items = [];
    for (const item of nextItems) {
        if (!oldById.has(identityKey(item))) {
            items.push({
                id: item.id,
                kind: "added",
                role: item.role,
                new: item,
                changedFields: [],
            });
        }
    }
    for (const item of prevItems) {
        if (!newById.has(identityKey(item))) {
            items.push({
                id: item.id,
                kind: "removed",
                role: item.role,
                old: item,
                changedFields: [],
            });
        }
    }
    for (const [key, oldItem] of oldById) {
        const newItem = newById.get(key);
        if (!newItem)
            continue;
        const changed = fieldsChanged(oldItem, newItem);
        if (changed.length > 0) {
            items.push({
                id: oldItem.id,
                kind: "modified",
                role: newItem.role,
                old: oldItem,
                new: newItem,
                changedFields: changed,
            });
        }
    }
    // Relationship deltas use canonical endpoints when a graph has resolved scope.
    const oldItemIdentities = new Set(prevItems.map(identityKey));
    const newItemIdentities = new Set(nextItems.map(identityKey));
    const surviving = new Set([...oldItemIdentities].filter((id) => newItemIdentities.has(id)));
    const oldRels = new Set(prevRels.map(relKey));
    const newRels = new Set(nextRels.map(relKey));
    const relationships = [];
    for (const rel of nextRels) {
        const isHistory = HISTORY_RELATION_TYPES.has(rel.type);
        if (!oldRels.has(relKey(rel)) &&
            (surviving.has(rel.fromIdentity ?? rel.fromId) || isHistory)) {
            relationships.push({ kind: "added", rel });
        }
    }
    for (const rel of prevRels) {
        if (!newRels.has(relKey(rel)) &&
            surviving.has(rel.fromIdentity ?? rel.fromId) &&
            surviving.has(rel.targetIdentity ?? rel.targetId)) {
            relationships.push({ kind: "removed", rel });
        }
    }
    return { items, relationships };
}
/**
 * Compare two graphs and return the delta between them.
 */
export function diffGraphs(prev, next) {
    return diffData(prev.getAllItems(), prev.getAllRelationships(), next.getAllItems(), next.getAllRelationships());
}
/**
 * Compare two JSON snapshots (already loaded) and return the delta between
 * them, without reconstructing a `TraceabilityGraph`.
 */
export function diffSnapshots(prev, next) {
    return diffData(prev.items, prev.relationships, next.items, next.relationships);
}
/** The item fields whose change counts as a change of meaning. */
const BODY_FIELDS = ["content", "title"];
function itemsAndRelationships(g) {
    return "getAllItems" in g
        ? { items: g.getAllItems(), relationships: g.getAllRelationships() }
        : { items: g.items, relationships: g.relationships };
}
/**
 * Diff a graph against a snapshot or another graph, when the two sides come
 * from different sources — a stored snapshot baseline compared to a freshly
 * harvested graph, for example. {@link diffGraphs} and {@link diffSnapshots}
 * remain for the same-kind cases.
 */
export function diffGraphLike(prev, next) {
    const p = itemsAndRelationships(prev);
    const n = itemsAndRelationships(next);
    return diffData(p.items, p.relationships, n.items, n.relationships);
}
/**
 * Report items edited in place after being baselined.
 *
 * A violation is an item that was in a `baselined` state in the baseline graph,
 * whose body (`content`/`title`) changed in the current graph, and that no item
 * supersedes in the current graph. Metadata-only changes (`attributes`, `tags`)
 * and a change that also supersedes the item are not violations.
 *
 * A projection of the delta: it reuses the field-level comparison and the
 * component-qualified identity, and reads supersession from the current
 * graph's `supersedes` relationships. Both arguments may be a
 * `TraceabilityGraph` or a `GraphSnapshot`, so a git baseline and a published
 * snapshot are compared the same way. `config` is a loaded config, or anything
 * exposing `workflow`; the frozen states come from `workflow.<role>.baselined`.
 */
export function immutabilityViolations(prev, next, config) {
    const prevData = itemsAndRelationships(prev);
    const nextData = itemsAndRelationships(next);
    const delta = diffData(prevData.items, prevData.relationships, nextData.items, nextData.relationships);
    // A successor declares `supersedes:<predecessor>`; the predecessor is the
    // relationship's target. Component-qualified when the graph has scope.
    const superseded = new Set();
    for (const rel of nextData.relationships) {
        if (rel.type.toLowerCase() === "supersedes") {
            superseded.add(rel.targetIdentity ?? rel.targetId);
        }
    }
    const baselinedStates = new Map();
    const frozen = (role) => {
        const key = role.toLowerCase();
        let states = baselinedStates.get(key);
        if (!states) {
            states = new Set((config.workflow?.[key]?.baselined ?? []).map((s) => String(s).toLowerCase()));
            baselinedStates.set(key, states);
        }
        return states;
    };
    const violations = [];
    for (const row of delta.items) {
        if (row.kind !== "modified" || !row.old || !row.new)
            continue;
        if (!frozen(row.old.role).has((row.old.status ?? "").toLowerCase()))
            continue;
        const changedFields = row.changedFields.filter((f) => BODY_FIELDS.includes(f));
        if (changedFields.length === 0)
            continue;
        if (superseded.has(itemIdentity(row.new)))
            continue;
        violations.push({
            id: row.new.id,
            role: row.new.role,
            changedFields,
        });
    }
    return violations;
}
