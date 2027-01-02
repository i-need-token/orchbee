import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { z } from 'zod';

import {
	branchChoices,
	standsInRepository,
	workspaceWorktrees,
	worktreesShareFolder,
} from '../worktree-choices';

const survey = z.array(
	z.looseObject({
		branches: z.array(
			z.strictObject({
				committedAt: z.number(),
				local: z.boolean(),
				name: z.string(),
				remote: z.string().nullable(),
			}),
		),
		checkouts: z.array(
			z.strictObject({
				branch: z.string().nullable(),
				linked: z.boolean(),
				missing: z.boolean(),
				path: z.string(),
				workspaces: z.array(z.looseObject({ workspaceId: z.string() })),
			}),
		),
		name: z.string(),
		root: z.string(),
	}),
);
const fields = { name: z.string(), survey: z.string() };
const corpusSchema = z.strictObject({
	branchChoices: z.array(z.strictObject({ ...fields, choices: z.array(z.unknown()) })),
	contractVersion: z.literal(1),
	sharedFolders: z.array(z.strictObject({ ...fields, shared: z.boolean(), source: z.string() })),
	stoodIn: z.array(z.strictObject({ ...fields, source: z.string(), stands: z.boolean() })),
	surveys: z.record(z.string(), survey),
	workspaceWorktrees: z.array(
		z.strictObject({ ...fields, directory: z.string(), worktrees: z.unknown() }),
	),
});

it('offers what the native Clients offer for the same repositories', async () => {
	const corpus = corpusSchema.parse(
		JSON.parse(
			await readFile(
				new URL(
					'../../../../schemas/workbench/v1/worktree-choices-conformance-v1.json',
					import.meta.url,
				),
				'utf8',
			),
		),
	);
	const repositories = (name: string) => corpus.surveys[name] ?? [];
	for (const { choices, name, survey: of } of corpus.branchChoices) {
		expect({ choices: branchChoices(repositories(of)), name }).toEqual({ choices, name });
	}
	for (const { directory, name, survey: of, worktrees } of corpus.workspaceWorktrees) {
		const found = workspaceWorktrees(repositories(of), directory);
		expect({ name, worktrees: found }).toEqual({ name, worktrees });
	}
	for (const { name, shared, source, survey: of } of corpus.sharedFolders) {
		const found = worktreesShareFolder(repositories(of), source);
		expect({ name, shared: found }).toEqual({ name, shared });
	}
	for (const { name, source, stands, survey: of } of corpus.stoodIn) {
		const found = standsInRepository(repositories(of), source);
		expect({ name, stands: found }).toEqual({ name, stands });
	}
});
