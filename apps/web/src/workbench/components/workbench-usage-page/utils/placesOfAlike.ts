import type { UsageMember } from '../model/usage-table';

/** How many of the folders above one tell it from others of the same name, at least. */
const LEAST_ABOVE = 2;

/** The folders above each of `paths`, as few as tell as many apart as the whole paths do. */
function foldersAbove(paths: readonly string[]): readonly string[] {
	const above = paths.map((path) => path.split(/[/\\]/u).filter(Boolean).slice(0, -1));
	const names = (count: number): readonly string[] =>
		above.map((folders) => folders.slice(-count).join('/'));
	const apart = (count: number): number =>
		new Set(names(count).map((name) => name.toLowerCase())).size;
	const deepest = above.reduce((most, folders) => Math.max(most, folders.length), LEAST_ABOVE);
	let count = LEAST_ABOVE;
	while (count < deepest && apart(count) < apart(deepest)) count += 1;
	return names(count);
}

/** Where those of `members` lie that share their name with another, by their key. */
export function placesOfAlike(members: readonly UsageMember[]): ReadonlyMap<string, string> {
	const alike = new Map<string, { readonly key: string; readonly path: string }[]>();
	for (const { key, name, path } of members) {
		if (path === undefined) continue;
		const others = alike.get(name);
		if (others === undefined) alike.set(name, [{ key, path }]);
		else others.push({ key, path });
	}
	const places = new Map<string, string>();
	for (const folders of alike.values()) {
		if (folders.length < 2) continue;
		const above = foldersAbove(folders.map(({ path }) => path));
		for (const [index, { key }] of folders.entries()) places.set(key, above[index] ?? '');
	}
	return places;
}
