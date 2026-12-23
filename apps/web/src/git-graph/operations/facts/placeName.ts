import type { GraphPlaces } from '../../types/git-graph-host';

/** The name of a working tree: its Workspace's, or else its folder's. */
export function placeName(places: GraphPlaces, path: string): string {
	const [name = path] = /[^/\\]+(?=[/\\]*$)/u.exec(path) ?? [];
	return places.get(path)?.name ?? name;
}
