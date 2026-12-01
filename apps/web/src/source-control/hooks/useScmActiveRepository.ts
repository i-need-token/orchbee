import * as React from 'react';

import type { FileResource } from '../../file-session';
import { scmRepositoryOf } from '../model/scmRepositoryOf';
import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';

interface UseScmActiveRepositoryOptions {
	/** The file the overlay's active tab shows; null without one. */
	readonly activeFile: FileResource | null;
	readonly model: SourceControlModel | null;
	readonly state: SourceControlState | null;
}

/**
 * The repository last used, as VS Code's active repository: that of the file the overlay shows, or of
 * the row focused in Source Control, whichever changed last. Focus counts only in a repository that
 * Changes shows, and goes to the first of those once it shows that one no longer.
 */
export function useScmActiveRepository({
	activeFile,
	model,
	state,
}: UseScmActiveRepositoryOptions): string | null {
	const [active, setActive] = React.useState<string | null>(null);
	const rules = state?.rules ?? null;
	const ofFile =
		activeFile === null || state === null || rules === null
			? null
			: (scmRepositoryOf(state.workspace, activeFile.path, rules)?.summary.repository ?? null);
	React.useEffect(() => {
		if (ofFile !== null) setActive(ofFile);
	}, [activeFile, ofFile]);
	React.useEffect(() => {
		if (model === null) return undefined;
		let focused: string | null = null;
		const shows = (repository: string): boolean =>
			model.state.visible.some(({ summary }) => summary.repository === repository);
		const follow = (repository: string): void => {
			if (repository === focused || !shows(repository)) return;
			focused = repository;
			setActive(repository);
		};
		const { changes, repositories } = model;
		const unsubscribes = [
			model.subscribe(() => {
				const [first] = model.state.visible;
				if (focused === null || shows(focused) || first === undefined) return;
				follow(first.summary.repository);
			}),
			changes.subscribe(() => {
				const index = changes.focus === null ? -1 : changes.indexOf(changes.focus);
				if (index < 0) return;
				const { element } = changes.rowAt(index);
				if (element.kind !== 'workspace') follow(element.repository);
			}),
			repositories.subscribe(() => {
				if (repositories.focus !== null) follow(repositories.focus);
			}),
		];
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
		};
	}, [model]);
	return active;
}
