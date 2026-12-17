import { z } from 'zod';

/** A branch, tag or commit a Worktree operation or setting names; empty is not a reference. */
export const WorktreeReferenceSchema = z
	.string()
	.min(1)
	.max(1024)
	.refine(
		(value) =>
			!value.startsWith('-') &&
			!/[\uD800-\uDFFF]/u.test(value) &&
			[...value].every((character) => {
				const code = character.codePointAt(0);
				return code !== undefined && code >= 32 && code !== 127;
			}) &&
			new TextEncoder().encode(value).length <= 1024,
		'Git reference must be bounded UTF-8 without control characters or a leading dash',
	)
	.brand<'WorktreeReference'>();
