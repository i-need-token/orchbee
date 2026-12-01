import type { GitRemote } from '../../file-session';

const GITHUB_URLS = [
	/^https:\/\/github\.com\/(?<owner>[^/]+)\/(?<name>[^/]+?)(?:\.git)?$/iu,
	/^git@github\.com:(?<owner>[^/]+)\/(?<name>[^/]+?)(?:\.git)?$/iu,
] as const;

/** VS Code's order of the remotes it opens GitHub by; the first of the others follows. */
const PREFERRED_REMOTES = ['upstream', 'origin'] as const;

/** A repository's page on GitHub, by its remotes as VS Code picks one; null without one there. */
export function scmGitHubRepositoryUrl(remotes: readonly GitRemote[]): string | null {
	const urls = new Map<string, string>();
	for (const { fetchUrl, name } of remotes) {
		for (const pattern of GITHUB_URLS) {
			const groups = fetchUrl === null ? undefined : pattern.exec(fetchUrl)?.groups;
			const owner = groups?.['owner'];
			const repository = groups?.['name'];
			if (owner !== undefined && repository !== undefined) {
				urls.set(
					name,
					`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`,
				);
			}
		}
	}
	for (const name of PREFERRED_REMOTES) {
		const url = urls.get(name);
		if (url !== undefined) return url;
	}
	return urls.values().next().value ?? null;
}
