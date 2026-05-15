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

function getInheritanceTree(target: Function): Function[] {
    return MetadataUtils.getInheritanceTree(target);
}

function findRelationTarget(target: Function, propertyName: string): Function | undefined {
    const tree = getInheritanceTree(target);
    const relation = getMetadataArgsStorage().relations.find(
        ({ target: relTarget, propertyName: relProp }) => tree.includes(relTarget as Function) && relProp === propertyName,
    );
    if (!relation) {
        return undefined;
    }
    return resolveRelationTargetType(relation.type);
}

function hasColumn(target: Function, propertyName: string): boolean {
    const tree = getInheritanceTree(target);
    return getMetadataArgsStorage().columns.some(
        ({ target: colTarget, propertyName: colProp }) => tree.includes(colTarget as Function) && colProp === propertyName,
    );
}

const FORBIDDEN_SEGMENTS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeSegment(segment: string): boolean {
    return !FORBIDDEN_SEGMENTS.has(segment);
}

export function isDottedKey(key: string): boolean {
    return key.includes('.');
}

export function splitDottedKey(key: string): string[] {
    return key.split('.');
}

export function validateRelationPath(entity: Function, dottedKey: string): RelationPathValidationResult {
    const segments = splitDottedKey(dottedKey);
    if (segments.length < 2 || segments.some((segment) => segment.length === 0)) {
        return { ok: false, failingSegment: dottedKey };
    }
    const unsafe = segments.find((segment) => !isSafeSegment(segment));
    if (unsafe !== undefined) {
        return { ok: false, failingSegment: unsafe };
    }

    let current: Function = entity;
    for (let i = 0; i < segments.length - 1; i++) {
        const segment = segments[i];
        const next = findRelationTarget(current, segment);
        if (!next) {
            return { ok: false, failingSegment: segment };
        }
        current = next;
    }

    const terminal = segments[segments.length - 1];
    if (findRelationTarget(current, terminal)) {
        return { ok: false, failingSegment: terminal };
    }
    if (!hasColumn(current, terminal)) {
        return { ok: false, failingSegment: terminal };
    }
    return { ok: true };
}

export function setNestedPath(target: Record<string, unknown>, segments: string[], value: unknown): void {
    let cursor: Record<string, unknown> = target;
    for (let i = 0; i < segments.length - 1; i++) {
        const segment = segments[i];
        if (!isSafeSegment(segment)) {
            return;
        }
        const existing = Object.prototype.hasOwnProperty.call(cursor, segment) ? cursor[segment] : undefined;
        if (existing === undefined || existing === null || typeof existing !== 'object') {
            cursor[segment] = {};
        }
        cursor = cursor[segment] as Record<string, unknown>;
    }
    const last = segments[segments.length - 1];
    if (!isSafeSegment(last)) {
        return;
    }
    cursor[last] = value;
}
