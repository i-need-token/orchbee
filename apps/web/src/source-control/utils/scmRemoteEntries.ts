import type { GitRemote } from '../../file-session';
import type { SourceControlPickEntry } from '../types/source-control-ports';

/** Remotes as VS Code's pickers list them, each described by where it fetches from. */
export function scmRemoteEntries(
	remotes: readonly GitRemote[],
): readonly SourceControlPickEntry<string>[] {
	return remotes.map(({ fetchUrl, name }) => ({
		description: fetchUrl ?? undefined,
		icon: { kind: 'product', name: 'cloud' },
		id: name,
		kind: 'item',
		label: name,
		value: name,
	}));
}
