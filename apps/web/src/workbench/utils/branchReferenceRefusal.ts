import { WorktreeReferenceSchema } from '@orchbee/workbench-client-protocol';

const MAXIMUM_REFERENCE_BYTES = 1024;
const utf8 = new TextEncoder();

/**
 * Why a text cannot name a branch or what one starts at, by the rule of every Client; null for one
 * that can, and for none.
 */
export function branchReferenceRefusal(text: string): 'invalid' | 'too-long' | null {
	if (text === '') return null;
	if (utf8.encode(text).length > MAXIMUM_REFERENCE_BYTES) return 'too-long';
	return WorktreeReferenceSchema.safeParse(text).success ? null : 'invalid';
}
