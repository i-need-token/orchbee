import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { WorkbenchRequestSchema, WorkbenchResponseSchema } from '../workbench-command-contract';

const caseSchema = z.strictObject({
	name: z.string(),
	direction: z.enum(['request', 'response']),
	document: z.unknown(),
	boundary: z.enum(['schema', 'semantic']).optional(),
});
const corpusSchema = z.strictObject({
	contractVersion: z.literal(1),
	valid: z.array(caseSchema),
	invalid: z.array(caseSchema),
	validJson: z.array(
		z.strictObject({
			name: z.string(),
			direction: z.enum(['request', 'response']),
			json: z.string(),
			canonical: z.unknown(),
		}),
	),
	// This test reads no invalid JSON text; a corpus that gains some is read here first.
	invalidJson: z.tuple([]).optional(),
});
const corpusFile = (name: string) =>
	readFile(new URL(`../../../../../schemas/workbench/v1/${name}`, import.meta.url), 'utf8');

describe('retained Worktree operations', () => {
	it('shares strict documents and semantic failures with the independent Rust binding', async () => {
		// The cases of a Worktree that starts an Agent came after the first corpus.
		const corpora = await Promise.all(
			[
				'workbench-worktree-conformance-v1.json',
				'workbench-worktree-agent-start-conformance-v1.json',
			].map(async (name) => corpusSchema.parse(JSON.parse(await corpusFile(name)))),
		);
		const corpus = {
			valid: corpora.flatMap((each) => each.valid),
			invalid: corpora.flatMap((each) => each.invalid),
			validJson: corpora.flatMap((each) => each.validJson),
		};
		const schema = z
			.record(z.string(), z.unknown())
			.parse(
				JSON.parse(
					await readFile(
						new URL(
							'../../../../../schemas/workbench/v1/workbench-worktree.schema.json',
							import.meta.url,
						),
						'utf8',
					),
				),
			);
		const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
		for (const test of corpus.valid) {
			const binding =
				test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema;
			expect(binding.safeParse(test.document).success).toBe(true);
			expect(validate(test.document)).toBe(true);
		}
		for (const test of corpus.invalid) {
			const binding =
				test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema;
			expect(binding.safeParse(test.document).success).toBe(false);
		}
		for (const test of corpus.invalid.filter((entry) => entry.boundary === 'schema')) {
			expect(validate(test.document)).toBe(false);
		}
		for (const test of corpus.validJson) {
			const binding =
				test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema;
			expect(binding.parse(JSON.parse(test.json))).toEqual(test.canonical);
		}
	});
});
