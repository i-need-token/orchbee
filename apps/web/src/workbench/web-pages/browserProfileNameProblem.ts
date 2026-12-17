import {
	WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES,
	WORKBENCH_RESERVED_BROWSER_PROFILE_NAMES,
	WorkbenchBrowserProfileNameSchema,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchBrowserProfile } from '../types/workbench-web-contents';

/** Why the Session would refuse a name for a new profile. */
export type BrowserProfileNameProblem =
	| { readonly kind: 'characters' }
	| { readonly kind: 'required' }
	| { readonly kind: 'reserved' }
	| { readonly kind: 'taken' }
	| { readonly kind: 'too-long'; readonly limit: number };

/**
 * Why the Session would refuse `name` for a new profile, by its own rules; null where it takes it. A
 * name is needed; the Default and Temporary profiles' names in every shipped language are taken, and
 * so is every listed profile's, one being deleted included, in any case; a name holds a bounded
 * number of UTF-8 bytes and no control character. `name` is as it would be sent, without the spaces
 * around what was typed.
 */
export function browserProfileNameProblem(
	name: string,
	profiles: readonly WorkbenchBrowserProfile[],
): BrowserProfileNameProblem | null {
	if (name === '') return { kind: 'required' };
	const folded = name.toLowerCase();
	const sameName = (other: string): boolean => other.toLowerCase() === folded;
	if (WORKBENCH_RESERVED_BROWSER_PROFILE_NAMES.some(sameName)) return { kind: 'reserved' };
	if (profiles.some((profile) => sameName(profile.name))) return { kind: 'taken' };
	if (new TextEncoder().encode(name).byteLength > WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES) {
		return { kind: 'too-long', limit: WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES };
	}
	// What the rules above leave the schema to refuse is a control character or a line break.
	return WorkbenchBrowserProfileNameSchema.safeParse(name).success ? null : { kind: 'characters' };
}
