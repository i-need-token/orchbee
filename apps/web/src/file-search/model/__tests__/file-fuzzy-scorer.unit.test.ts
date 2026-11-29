import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
	FuzzyItemComparer,
	prepareFuzzyQuery,
	scoreFuzzyItem,
	topItems,
	type FuzzyItem,
	type FuzzyItemScore,
	type FuzzyPathRules,
} from '../file-fuzzy-scorer';

// The corpus the backend's port is held to: VS Code's own answers for a cached file search, under
// the separators and path case of each platform.
const range = z.tuple([z.number().int(), z.number().int()]);
const corpus = z
	.strictObject({
		lists: z.array(
			z.strictObject({
				cases: z.array(
					z.strictObject({
						maxResults: z.number().int().positive(),
						outcomes: z.array(
							z.strictObject({
								limitHit: z.boolean(),
								platforms: z.array(z.enum(['linux', 'macos', 'windows'])),
								results: z.array(
									z.tuple([z.number().int(), z.number().int(), z.array(range), z.array(range)]),
								),
							}),
						),
						query: z.string(),
					}),
				),
				files: z.array(z.tuple([z.number().int(), z.string()])),
				folders: z.array(z.string()),
			}),
		),
		notes: z.string(),
	})
	.parse(
		JSON.parse(
			await readFile(
				new URL('../../../../../orchbee-files/src/search/tests/quick-open.json', import.meta.url),
				'utf8',
			),
		),
	);

const PLATFORMS: Readonly<Record<'linux' | 'macos' | 'windows', FuzzyPathRules>> = {
	linux: { caseSensitive: true, separator: '/' },
	macos: { caseSensitive: false, separator: '/' },
	windows: { caseSensitive: false, separator: '\\' },
};

interface Candidate {
	readonly index: number;
	readonly item: FuzzyItem;
	readonly score: FuzzyItemScore;
}

/** The backend's view of a listed file: its name, its folder relative to the root, its path. */
function listedFile(path: string, rules: FuzzyPathRules): FuzzyItem {
	const at = path.lastIndexOf(rules.separator);
	return { description: at < 0 ? '.' : path.slice(0, at), label: path.slice(at + 1), path };
}

/** VS Code's `fuzzyContains`, which a cached search filters the list with before scoring. */
function fuzzyContains(target: string, queryLower: string): boolean {
	if (target === '' || queryLower === '' || target.length < queryLower.length) return false;
	const lower = target.toLowerCase();
	let at = -1;
	for (const unit of queryLower.split('')) {
		at = lower.indexOf(unit, at + 1);
		if (at < 0) return false;
	}
	return true;
}

describe('file fuzzy scorer', () => {
	it("scores, highlights and orders a cached file search as VS Code's does", () => {
		const comparer = new FuzzyItemComparer('en');
		for (const list of corpus.lists) {
			for (const { maxResults, outcomes, query: typed } of list.cases) {
				for (const outcome of outcomes) {
					for (const platform of outcome.platforms) {
						const rules = PLATFORMS[platform];
						const native = (path: string): string =>
							rules.separator === '\\' ? path.replaceAll('/', '\\') : path;
						const query = prepareFuzzyQuery(typed, rules.separator);
						const named = list.folders.length > 1;
						const matched: Candidate[] = list.files.flatMap(([folder, listed], index) => {
							const path = native(listed);
							const target = named
								? `${list.folders[folder] ?? ''}${rules.separator}${path}`
								: path;
							if (!fuzzyContains(target, query.normalizedLower)) return [];
							const item = listedFile(path, rules);
							return [{ index, item, score: scoreFuzzyItem(item, query, true, rules) }];
						});
						const found = topItems(
							matched,
							(one, other) => comparer.compare(one.item, one.score, other.item, other.score, query),
							maxResults,
						);
						// The platform and the query name a failing case.
						const context = `${platform} ${JSON.stringify(typed)}`;
						expect({
							context,
							limitHit: matched.length > maxResults,
							results: found.map(({ index, score }) => [
								index,
								score.score,
								score.labelMatches,
								score.descriptionMatches,
							]),
						}).toEqual({ context, limitHit: outcome.limitHit, results: outcome.results });
					}
				}
			}
		}
	});
});
