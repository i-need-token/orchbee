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
	// This test reads no JSON text; a corpus that gains some is read here first.
	validJson: z.tuple([]),
	invalidJson: z.tuple([]),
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

const binds = (test: z.infer<typeof caseSchema>) =>
	(test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema).safeParse(
		test.document,
	).success;

describe('Agent lookups', () => {
	it('shares strict documents and semantic failures with the independent Rust binding', async () => {
		const corpus = corpusSchema.parse(await json('workbench-agent-lookup-conformance-v1.json'));
		// The schema bounds a text's length beside the reference that types it, which strict mode refuses.
		const ajv = new Ajv2020({ allErrors: true, strict: false });
		ajv.addFormat(
			'orchbee-uint64',
			(value: string) =>
				/^(?:0|[1-9][0-9]{0,19})$/u.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n,
		);
		// The lookup names the Agents and models as Workbench commands do.
		ajv.addSchema(
			await Promise.all(
				[
					'workbench.schema.json',
					'workbench-client-view.schema.json',
					'workbench-panel-graphics.schema.json',
					'workbench-command.schema.json',
				].map(json),
			),
		);
		const validate = ajv.compile(await json('workbench-agent-lookup.schema.json'));
		const mismatches: string[] = [];
		for (const test of corpus.valid) {
			if (!binds(test)) mismatches.push(`${test.name}: binding refuses`);
			if (!validate(test.document)) mismatches.push(`${test.name}: schema refuses`);
		}
		for (const test of corpus.invalid) {
			if (binds(test)) mismatches.push(`${test.name}: binding admits`);
			const schemaAdmits = validate(test.document);
			if (test.boundary === 'schema' && schemaAdmits) {
				mismatches.push(`${test.name}: schema admits`);
			}
			if (test.boundary === 'semantic' && !schemaAdmits) {
				mismatches.push(`${test.name}: schema refuses`);
			}
		}
		expect(mismatches).toEqual([]);
	});
});
