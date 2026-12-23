import { reachedFrom } from '../../graph/graph-rows';
import type { ReadHistory } from '../../model/shown-history';
import { usualRemote, type GraphPoint } from './graph-points';

/** The page of a commit, branch or tag on the site its remote is on. */
export interface WebPage {
	/** Whether the remote has it, as far as was read, so that there is such a page. */
	readonly there: boolean;
	/** What people call the site. */
	readonly site: string;
	readonly url: string;
}

interface Site {
	/** Where the page of a commit is, below the repository's. */
	readonly commit: string;
	readonly host: RegExp;
	readonly name: string;
	/** Where the page of a branch or tag is. */
	readonly tree: string;
}

/** The sites whose pages are known; a company's own one is known by its name. */
const SITES: readonly Site[] = [
	{ commit: 'commit/', host: /(?:^|[.-])github\./u, name: 'GitHub', tree: 'tree/' },
	{ commit: '-/commit/', host: /(?:^|[.-])gitlab\./u, name: 'GitLab', tree: '-/tree/' },
	{ commit: 'commits/', host: /^bitbucket\.org$/u, name: 'Bitbucket', tree: 'src/' },
	{ commit: 'commit/', host: /^gitee\.com$/u, name: 'Gitee', tree: 'tree/' },
	{ commit: 'commit/', host: /^codeberg\.org$/u, name: 'Codeberg', tree: 'src/' },
];

/** `https://user@host:port/path`, `ssh://git@host:port/path`, and `git@host:path`. */
const REMOTE_URL =
	/^(?:(?:https?|ssh|git):\/\/(?:[^/@]*@)?(?<host>[^/:]+)(?::\d+)?\/|(?:[^/@:]+@)?(?<short>[^/:]{2,}):)(?<path>.+?)(?:\.git)?\/?$/iu;

/** The address of a repository on a site from the one Git uses; null for any other place. */
function repositoryPage(remote: string): { readonly page: string; readonly site: Site } | null {
	const { host, path, short } = REMOTE_URL.exec(remote)?.groups ?? {};
	const name = (host ?? short ?? '').toLowerCase();
	const site = SITES.find((each) => each.host.test(name));
	if (site === undefined || path === undefined) return null;
	const parts = path.split('/').filter((part) => part !== '');
	return { page: `https://${name}/${parts.map(encodeURIComponent).join('/')}`, site };
}

/** Null where none of the repository's remotes is on a site whose pages are known. */
export function webPage(
	history: ReadHistory,
	{ commit, reference, row }: GraphPoint,
): WebPage | null {
	const { graph, index, references } = history;
	const wanted = reference?.remote ?? usualRemote(history);
	const remote = graph.remotes.find(({ name }) => name === wanted);
	const found = remote?.fetchUrl === undefined ? null : repositoryPage(remote.fetchUrl ?? '');
	if (found === null) return null;
	const { page, site } = found;
	if (reference === null) {
		const tips = references.all
			.filter(({ kind, remote: on }) => kind === 'remote-branch' && on === wanted)
			.map((tip) => index.rowOf(tip.commit));
		return {
			site: site.name,
			there: reachedFrom(graph.commits, tips)[row] === 1,
			url: `${page}/${site.commit}${commit}`,
		};
	}
	const upstream =
		reference.upstream === null ? undefined : references.byName.get(reference.upstream);
	// Git keeps no record of which tags a remote has.
	const on = reference.kind === 'branch' ? upstream : reference;
	const name = (on ?? reference).local;
	return {
		site: site.name,
		there: on !== undefined,
		url: `${page}/${site.tree}${name.split('/').map(encodeURIComponent).join('/')}`,
	};
}
