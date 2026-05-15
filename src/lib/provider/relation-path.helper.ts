/* eslint-disable @typescript-eslint/ban-types */
import { getMetadataArgsStorage } from 'typeorm';
import { MetadataUtils } from 'typeorm/metadata-builder/MetadataUtils';

import type { RelationTypeInFunction } from 'typeorm/metadata/types/RelationTypeInFunction';

export type RelationPathValidationResult = { ok: true } | { ok: false; failingSegment: string };

function resolveRelationTargetType(type: RelationTypeInFunction): Function | undefined {
    if (typeof type !== 'function') {
        return undefined;
    }
    try {
        const result = (type as () => unknown)();
        if (typeof result === 'function') {
            return result as Function;
        }
    } catch {
        return type as Function;
    }
    return type as Function;
}

function findRelationTarget(target: Function, propertyName: string): Function | undefined {
    const tree = MetadataUtils.getInheritanceTree(target);
    const relation = getMetadataArgsStorage().relations.find((r) => tree.includes(r.target as Function) && r.propertyName === propertyName);
    return relation && resolveRelationTargetType(relation.type);
}

function hasColumn(target: Function, propertyName: string): boolean {
    const tree = MetadataUtils.getInheritanceTree(target);
    return getMetadataArgsStorage().columns.some((c) => tree.includes(c.target as Function) && c.propertyName === propertyName);
}

export function validateRelationPath(entity: Function, dottedKey: string): RelationPathValidationResult {
    const segments = dottedKey.split('.');
    if (segments.length < 2 || segments.some((s) => s.length === 0)) {
        return { ok: false, failingSegment: dottedKey };
    }
    let current: Function = entity;
    for (let i = 0; i < segments.length - 1; i++) {
        const next = findRelationTarget(current, segments[i]);
        if (!next) {
            return { ok: false, failingSegment: segments[i] };
        }
        current = next;
    }
    const terminal = segments.at(-1)!;
    if (findRelationTarget(current, terminal)) {
        return { ok: false, failingSegment: terminal };
    }
    if (!hasColumn(current, terminal)) {
        return { ok: false, failingSegment: terminal };
    }
    return { ok: true };
}
