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
const SCHEMA_ID = 'https://orchbee.dev/schemas/workbench/v1/workbench-navigation-icons.schema.json';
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
const schemas = async () => {
	const ajv = new Ajv2020({ allErrors: true, strict: false });
	ajv.addFormat(
		'orchbee-uint64',
		(value: string) =>
			/^(?:0|[1-9][0-9]{0,19})$/u.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n,
	);
	ajv.addSchema(
		await Promise.all(
			['workbench.schema.json', 'workbench-navigation-icons.schema.json'].map(json),
		),
	);
	return ajv;
};

const binds = (test: z.infer<typeof caseSchema>) =>
	(test.direction === 'request' ? WorkbenchRequestSchema : WorkbenchResponseSchema).safeParse(
		test.document,
	).success;

const IMAGE_BYTES = 128 * 1024;
const IMAGES_BYTES = 2 * 1024 * 1024;
const identity = {
	protocolVersion: 1,
	requestId: '00000000000000000000000000000001',
	sessionId: '00000000000000000000000000000002',
};
/** The address of a picture whose data decodes to `bytes` bytes. */
const pictureOf = (bytes: number) =>
	`data:image/png;base64,${'AAAA'.repeat(Math.floor(bytes / 3))}${['', 'AA==', 'AAA='][bytes % 3] ?? ''}`;
const workspaceId = (index: number) => (index + 1).toString(16).padStart(32, '0');
const current = (pictures: readonly number[]) => ({
	...identity,
	kind: 'workbench.navigation-icons.result',
	outcome: {
		kind: 'current',
		icons: {
			revision: '1',
			projects: [],
			workspaces: pictures.map((bytes, index) => ({
				workspaceId: workspaceId(index),
				choice: { picture: { kind: 'image', source: pictureOf(bytes) } },
			})),
		},
	},
});
const full = Array.from({ length: IMAGES_BYTES / IMAGE_BYTES }, () => IMAGE_BYTES);

describe('Navigation icons', () => {
	it('shares strict documents and semantic failures with the independent Rust binding', async () => {
		const corpus = corpusSchema.parse(await json('workbench-navigation-icons-conformance-v1.json'));
		const validate = (await schemas()).getSchema(SCHEMA_ID);
		if (validate === undefined) throw new Error('Navigation icons schema missing');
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

	it('bounds one picture and all pictures together by the bytes they decode to', () => {
		const admits = (document: unknown) => WorkbenchResponseSchema.safeParse(document).success;
		expect(admits(current([IMAGE_BYTES]))).toBe(true);
		expect(admits(current([IMAGE_BYTES + 1]))).toBe(false);
		expect(admits(current(full))).toBe(true);
		expect(admits(current([...full, 1]))).toBe(false);
		// A picture past its bound still reaches the Server, which refuses it by name.
		expect(
			WorkbenchRequestSchema.safeParse({
				...identity,
				kind: 'workbench.navigation-icons',
				action: {
					kind: 'choose',
					target: { kind: 'workspace', workspaceId: workspaceId(0) },
					choice: { picture: { kind: 'image', source: pictureOf(2 * IMAGE_BYTES) } },
				},
			}).success,
		).toBe(true);
	});
});
