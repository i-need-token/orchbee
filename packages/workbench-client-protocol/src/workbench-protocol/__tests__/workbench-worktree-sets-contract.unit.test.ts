import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { WorkbenchRequestSchema, WorkbenchResponseSchema } from '../workbench-command-contract';

const caseSchema = z.strictObject({
	name: z.string(),
	schema: z.string(),
	direction: z.enum(['request', 'response']),
	boundary: z.enum(['schema', 'semantic']).optional(),
	document: z.unknown(),
});
const corpusSchema = z.strictObject({
	contractVersion: z.literal(1),
	valid: z.array(caseSchema),
	invalid: z.array(caseSchema),
});
const json = async (name: string) =>
	z
		.record(z.string(), z.unknown())
		.parse(
			JSON.parse(
				await readFile(
					new URL(`../../../../../schemas/workbench/v1/${name}`, import.meta.url),
					'utf8',
				),
			),
		);

it('shares what a peer that lists worktree-sets sends with the independent Rust binding', async () => {
	const corpus = corpusSchema.parse(await json('workbench-worktree-sets-conformance-v1.json'));
	const ajv = new Ajv2020({ allErrors: true, strict: false });
	const names = new Set([...corpus.valid, ...corpus.invalid].map((test) => test.schema));
	const schemas = new Map(
		await Promise.all(
			[...names].map(async (name) => {
				const validate = ajv.compile(await json(`${name}.schema.json`));
				return [name, validate] as const;
			}),
		),
	);
	const mismatches: string[] = [];
	for (const test of corpus.valid) {
		const bound = (
			test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema
		).safeParse(test.document);
		expect({ document: bound.data, name: test.name }).toEqual({
			document: test.document,
			name: test.name,
		});
		if (schemas.get(test.schema)?.(test.document) !== true) {
			mismatches.push(`${test.name}: schema refuses`);
		}
	}
	for (const test of corpus.invalid) {
		const bound = (
			test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema
		).safeParse(test.document);
		if (bound.success) mismatches.push(`${test.name}: binding admits`);
		if (schemas.get(test.schema)?.(test.document) !== (test.boundary === 'semantic')) {
			mismatches.push(`${test.name}: schema draws the line elsewhere`);
		}
	}
	expect(mismatches).toEqual([]);
});
