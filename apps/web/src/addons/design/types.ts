/**
 * Design Studio's answers, as its screens get them from the API (packages/api-client, generated from the add-on's
 * schemas in packages/core/src/addons/design/schemas.ts).
 */
import type { Ok } from '@/lib/api/types';

export type DesignList = Ok<'/v1/queries/design.design.list'>;
export type DesignRow = DesignList['designs'][number];
export type DesignDetail = Ok<'/v1/queries/design.design.get'>;
export type DesignKit = Ok<'/v1/queries/design.kit.get'>;
export type StarterList = Ok<'/v1/queries/design.starter.list'>;
export type StarterRow = StarterList['starters'][number];
export type DesignVersion = Ok<'/v1/queries/design.version.list'>['versions'][number];
