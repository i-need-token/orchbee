import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { expect, it } from 'vitest';
import { z } from 'zod';

import { webContentFilePath } from '../webContentFilePath';
import { WorkbenchWebContentFileUrlSchema } from '../workbench-protocol';

const corpusSchema = z.strictObject({
	addresses: z.array(z.strictObject({ path: z.string(), url: z.string() })),
	contractVersion: z.literal(1),
	refused: z.array(z.string()),
	// What the address field and `orchbee browser open` read from text.
	written: z.array(z.unknown()),
});

const json = async (name: string): Promise<unknown> =>
	JSON.parse(
		await readFile(new URL(`../../../../schemas/workbench/v1/${name}`, import.meta.url), 'utf8'),
	);

it('admits the addresses of files the Rust binding does, and shows the same paths for them', async () => {
	const corpus = corpusSchema.parse(await json('web-content-file-url-conformance-v1.json'));
	const ajv = new Ajv2020({ formats: { 'orchbee-uint64': true } });
	ajv.addSchema(z.record(z.string(), z.unknown()).parse(await json('workbench.schema.json')));
	const schema = ajv.compile({
		$ref: 'urn:orchbee:schema:workbench:v1#/$defs/webContentFileUrl',
	});
	const read = (url: string) => ({
		binding: WorkbenchWebContentFileUrlSchema.safeParse(url).success,
		schema: schema(url),
		url,
	});
	for (const { path, url } of corpus.addresses) {
		expect(read(url)).toEqual({ binding: true, schema: true, url });
		expect(webContentFilePath(url)).toBe(path);
	}
	for (const url of corpus.refused) {
		expect(read(url)).toEqual({ binding: false, schema: false, url });
	}
});
