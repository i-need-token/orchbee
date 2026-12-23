import type {
	ConversationApprovalSubject,
	ConversationFileChange,
} from '../agent-conversation-model';

/** A path by which the ways to write it compare. */
function comparedPath(path: string): string {
	return path.replaceAll('\\', '/').toLowerCase();
}

/** Whether both name one file, which the Agent writes whole on its screen and as it likes in a call. */
export function sameFile(left: string, right: string): boolean {
	const one = comparedPath(left);
	const other = comparedPath(right);
	return one.endsWith(other) || other.endsWith(one);
}

/**
 * Those of `calls` that change the file the Agent's screen draws as `drawn`: the ones that name it, or
 * where none does the ones that may, as the screen cuts a path too long for it at its edge.
 */
export function changingFile<Call extends { readonly changes: readonly ConversationFileChange[] }>(
	calls: readonly Call[],
	drawn: string,
): readonly Call[] {
	const naming = (names: (path: string) => boolean): readonly Call[] =>
		calls.filter(({ changes }) => changes.some(({ path }) => names(path)));
	const named = naming((path) => sameFile(path, drawn));
	if (named.length > 0) return named;
	const start = comparedPath(drawn);
	return naming((path) => comparedPath(path).startsWith(start));
}

/** What the Agent asks to do to a file, as `change`, what its call would do, says rather than its screen. */
export function subjectOf(
	{ change, path }: ConversationFileChange,
	drawn: string,
): ConversationApprovalSubject {
	return {
		// Its screen asks to create any file it writes, one it only adds to as well.
		kind: change === 'created' ? 'create' : 'edit',
		path: path.length > drawn.length ? path : drawn,
	};
}
