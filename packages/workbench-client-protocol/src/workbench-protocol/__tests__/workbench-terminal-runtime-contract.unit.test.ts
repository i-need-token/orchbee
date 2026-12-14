import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { WorkbenchRequestSchema, WorkbenchResponseSchema } from '../workbench-command-contract';
import { WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES } from '../workbench-terminal-runtime-contract';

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

describe('Terminal runtime', () => {
	it('shares strict documents and bounds with the independent Rust binding', async () => {
		const corpora = [
			corpusSchema.parse(await json('workbench-terminal-runtime-conformance-v1.json')),
			corpusSchema.parse(
				await json('workbench-terminal-runtime-machine-updates-conformance-v1.json'),
			),
			corpusSchema.parse(await json('workbench-terminal-runtime-hub-elevated-conformance-v1.json')),
		];
		const ajv = new Ajv2020({ allErrors: true, strict: false });
		ajv.addFormat(
			'orchbee-uint64',
			(value: string) =>
				/^(?:0|[1-9][0-9]{0,19})$/u.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n,
		);
		ajv.addSchema(await json('workbench.schema.json'));
		const validate = ajv.compile(await json('workbench-terminal-runtime.schema.json'));
		const binds = (test: z.infer<typeof caseSchema>) =>
			(test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema).safeParse(
				test.document,
			).success;
		const mismatches: string[] = [];
		for (const corpus of corpora) {
			for (const test of corpus.valid) {
				if (!binds(test)) mismatches.push(`${test.name}: binding refuses`);
				if (!validate(test.document)) mismatches.push(`${test.name}: schema refuses`);
			}
			for (const test of corpus.invalid) {
				if (binds(test)) mismatches.push(`${test.name}: binding admits`);
				if (test.boundary === 'schema' && validate(test.document)) {
					mismatches.push(`${test.name}: schema admits`);
				}
			}
		}
		expect(mismatches).toEqual([]);
	});

	it('admits the longest result, which is its exact bound', () => {
		const machines = 64;
		const stops = 1024;
		const id = (kind: bigint, index: number) =>
			((kind << 64n) | BigInt(index + 1)).toString(16).padStart(32, '0');
		const longest = {
			kind: 'workbench.terminal-runtime.result',
			protocolVersion: 1,
			requestId: id(1n, 0),
			sessionId: id(2n, 0),
			outcome: {
				kind: 'current',
				runtime: {
					revision: '18446744073709551615',
					state: 'reconnecting',
					// A quote takes two bytes in JSON, the longest a printable character takes.
					machines: Array.from({ length: machines }, (_, index) => ({
						machine: id(3n, index),
						state: 'held-by-session',
						holder: { version: '"'.repeat(64), session: 's'.repeat(64) },
					})),
					stops: Array.from({ length: stops }, (_, index) => ({
						presentationId: id(4n, index),
						machine: id(3n, index % machines),
						reason: 'reclaimed',
					})),
				},
			},
		};
		expect(new TextEncoder().encode(JSON.stringify(longest)).length).toBe(
			WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES,
		);
		expect(WorkbenchResponseSchema.safeParse(longest).success).toBe(true);
	});
});
