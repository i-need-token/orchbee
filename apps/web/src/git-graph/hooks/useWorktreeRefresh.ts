import { useEffect } from 'react';

import type { GitGraphModel } from '../model/GitGraphModel';
import type { GitGraphHost } from '../types/git-graph-host';

/** The repository's other working trees where an Agent is at work, by their paths. */
function worktreesAtWork(host: GitGraphHost, model: GitGraphModel): string {
	const places = host.places();
	const atWork = model.state().worktrees.filter(({ path }) => {
		const agents = places.get(path)?.agents ?? [];
		return agents.some(({ look }) => look.tone === 'working');
	});
	return JSON.stringify(atWork.map(({ path }) => path));
}

/**
 * Looks at the other working trees again once their uncommitted changes may differ, which nothing
 * tells: an Agent there began or ended its work, or the window comes to the front.
 */
export function useWorktreeRefresh(host: GitGraphHost, model: GitGraphModel): void {
	useEffect(() => {
		let before = worktreesAtWork(host, model);
		const refresh = (): void => model.refreshWorktrees();
		const stopPlaces = host.subscribePlaces(() => {
			const now = worktreesAtWork(host, model);
			if (now === before) return;
			before = now;
			refresh();
		});
		window.addEventListener('focus', refresh);
		return () => {
			stopPlaces();
			window.removeEventListener('focus', refresh);
		};
	}, [host, model]);
}
