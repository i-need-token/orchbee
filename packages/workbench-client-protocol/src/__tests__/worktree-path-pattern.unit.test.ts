import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { z } from 'zod';

import {
	worktreePathExample,
	worktreePathForDirectory,
	worktreePathPatternFor,
	worktreePathPatternRefusal,
} from '../worktree-path-pattern';

const resolution = z.strictObject({
	branch: z.string(),
	path: z.string().optional(),
	pattern: z.string(),
	repositoryRoot: z.string(),
});
const corpusSchema = z.strictObject({
	contractVersion: z.literal(1),
	defaultPattern: z.string(),
	directories: z.array(
		z.strictObject({
			folder: z.string(),
			pattern: z.string().nullable(),
			settingsFile: z.string().nullable(),
		}),
	),
	examples: z.array(
		z.strictObject({
			branch: z.string().nullable(),
			example: z.string().nullable(),
			pattern: z.string(),
			repositoryRoot: z.string(),
		}),
	),
	folderNames: z.array(z.strictObject({ branch: z.string(), folder: z.string() })),
	groups: z.array(
		z.strictObject({
			branch: z.string(),
			group: z.string(),
			path: z.string(),
			pattern: z.string(),
			repositoryRoot: z.string(),
		}),
	),
	invalidPatterns: z.array(
		z.strictObject({
			pattern: z.string(),
			reason: z.enum(['invalid-path', 'missing-branch', 'unknown-variable']),
		}),
	),
	resolutions: z.array(resolution),
	unresolvable: z.array(resolution),
	validPatterns: z.array(z.string()),
});

const corpus = async () =>
	corpusSchema.parse(
		JSON.parse(
			await readFile(
				new URL(
					'../../../../schemas/workbench/v1/worktree-path-conformance-v1.json',
					import.meta.url,
				),
				'utf8',
			),
		),
	);

it('admits and refuses the patterns the Rust binding does', async () => {
	const cases = await corpus();
	expect(worktreePathPatternRefusal(cases.defaultPattern)).toBeNull();
	for (const pattern of cases.validPatterns) expect(worktreePathPatternRefusal(pattern)).toBeNull();
	for (const { pattern, reason } of cases.invalidPatterns) {
		expect(worktreePathPatternRefusal(pattern)).toBe(reason);
	}
});

it('gives branches the folder names the Rust binding does', async () => {
	for (const { branch, folder } of (await corpus()).folderNames) {
		expect(worktreePathExample('/trees/{branch}', '/srv/app', branch)).toBe(`/trees/${folder}`);
	}
});

it('previews the destinations the Server creates', async () => {
	const cases = await corpus();
	for (const { branch, path, pattern, repositoryRoot } of cases.resolutions) {
		expect(worktreePathExample(pattern, repositoryRoot, branch)).toBe(path);
	}
	// A rule at `~` shows as written, as the examples pin; every other one the Server refuses has none.
	const refused = cases.unresolvable.filter(({ pattern }) => !pattern.startsWith('~'));
	for (const { branch, pattern, repositoryRoot } of refused) {
		expect(worktreePathExample(pattern, repositoryRoot, branch)).toBeNull();
	}
});

it('previews the folder that holds the worktrees of several repositories', async () => {
	for (const { branch, group, path, pattern, repositoryRoot } of (await corpus()).groups) {
		expect(worktreePathExample(pattern, repositoryRoot, branch, group)).toBe(path);
	}
});

// A folder typed for one branch becomes the rule for every later one, which must not share it.
it.each([
	['D:\\wt\\orchbee-feature-login', 'feature/login', 'D:\\wt\\orchbee-{branch}'],
	['D:\\wt\\feature-login\\orchbee\\', 'feature/login', 'D:\\wt\\{branch}\\orchbee'],
	['\\\\?\\D:\\wt\\login', 'login', '\\\\?\\D:\\wt\\{branch}'],
	// Part of a longer word is not the branch.
	['/srv/trees/blogin/app', 'login', '/srv/trees/blogin/{branch}'],
	['/srv/trees/app', null, '/srv/trees/{branch}'],
	['/srv/trees/app', 'login', '/srv/trees/{branch}'],
	['D:\\', 'login', null],
	['/srv/{trees}/login', 'login', null],
])('reads the rule %s stands for with the branch %s', (path, branch, pattern) => {
	expect(worktreePathPatternFor(path, branch)).toBe(pattern);
});

it('shows the patterns and examples the Rust binding does', async () => {
	const cases = await corpus();
	for (const { folder, pattern, settingsFile } of cases.directories) {
		expect(worktreePathForDirectory(folder, settingsFile)).toBe(pattern);
	}
	for (const { branch, example, pattern, repositoryRoot } of cases.examples) {
		expect(worktreePathExample(pattern, repositoryRoot, branch)).toBe(example);
	}
});
