import { randomUUID } from 'node:crypto';

/** Mirrors src/app/core/utils/id.util.ts so ids look the same on both sides. */
export function generateId(prefix = 'id') {
  return `${prefix}_${randomUUID()}`;
}
