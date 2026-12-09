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
describe('Workspace local Git observation', () => {
	it('matches the shared Rust workspace Git corpora and closed shapes', async () => {
		const corpusSchema = z.strictObject({
			contractVersion: z.literal(1),
			valid: z.array(caseSchema),
			invalid: z.array(caseSchema),
		});
		const corpora = await Promise.all(
			[
				'workbench-workspace-git-conformance-v1.json',
				'workbench-workspace-git-changes-conformance-v1.json',
			].map(async (name) =>
				corpusSchema.parse(
					JSON.parse(
						await readFile(
							new URL(`../../../../../schemas/workbench/v1/${name}`, import.meta.url),
							'utf8',
						),
					),
				),
			),
		);
		const schema = z
			.record(z.string(), z.unknown())
			.parse(
				JSON.parse(
					await readFile(
						new URL(
							'../../../../../schemas/workbench/v1/workbench-workspace-git.schema.json',
							import.meta.url,
						),
						'utf8',
					),
				),
			);
		const ajv = new Ajv2020({ allErrors: true, strict: true });
		ajv.addFormat('orchbee-uint64', {
			type: 'string',
			validate: (value) =>
				/^(0|[1-9][0-9]*)$/u.test(value) && BigInt(value) <= 18446744073709551615n,
		});
		const validate = ajv.compile(schema);
		for (const corpus of corpora) {
			for (const test of corpus.valid) {
				const binding =
					test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema;
				binding.parse(test.document);
				expect({ name: test.name, accepted: validate(test.document) }).toEqual({
					name: test.name,
					accepted: true,
				});
			}
			for (const test of corpus.invalid) {
				const binding =
					test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema;
				expect({ name: test.name, accepted: binding.safeParse(test.document).success }).toEqual({
					name: test.name,
					accepted: false,
				});
			}
			for (const test of corpus.invalid.filter((entry) => entry.boundary === 'schema')) {
				expect({ name: test.name, accepted: validate(test.document) }).toEqual({
					name: test.name,
					accepted: false,
				});
			}
		}
	});
});
