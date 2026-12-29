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

const schemas = (names: readonly string[]) =>
	Promise.all(names.map((name) => json(`${name}.schema.json`)));

/** What the request contracts refer to. */
const SHARED = [
	'workbench',
	'workbench-client-view',
	'workbench-panel-graphics',
	'workbench-command',
];

const binds = (test: z.infer<typeof caseSchema>) =>
	(test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema).safeParse(
		test.document,
	).success;

describe('Web pages', () => {
	it.each([
		['workbench-pages', ['workbench-pages']],
		['workbench-local-page-operations', ['workbench-pages']],
		[
			'workbench-page-leave',
			['workbench-tab-set-close', 'workbench-workspace-group-close', 'workbench-worktree'],
		],
	])(
		'shares the strict documents of %s with the independent Rust binding',
		async (name, owners) => {
			const corpus = corpusSchema.parse(await json(`${name}-conformance-v1.json`));
			const ajv = new Ajv2020({ allErrors: true, strict: false });
			ajv.addFormat(
				'orchbee-uint64',
				(value: string) =>
					/^(?:0|[1-9][0-9]{0,19})$/u.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n,
			);
			for (const schema of await schemas(SHARED)) ajv.addSchema(schema);
			const contracts = (await schemas(owners)).map((schema) => ajv.compile(schema));
			const validate = (document: unknown) => contracts.some((contract) => contract(document));
			const mismatches: string[] = [];
			for (const test of corpus.valid) {
				if (!binds(test)) mismatches.push(`${test.name}: binding refuses`);
				if (!validate(test.document)) mismatches.push(`${test.name}: schema refuses`);
			}
			for (const test of corpus.invalid) {
				if (binds(test)) mismatches.push(`${test.name}: binding admits`);
				if ((test.boundary === 'schema') === validate(test.document))
					mismatches.push(`${test.name}: schema disagrees with its boundary`);
			}
			expect(mismatches).toEqual([]);
		},
	);
});
