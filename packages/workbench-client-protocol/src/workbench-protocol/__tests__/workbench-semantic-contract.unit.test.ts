import { readFile } from 'node:fs/promises';

import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
	SessionIdSchema,
	WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES,
	WorkbenchDeltaSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchPanelNodeSchema,
	WorkbenchPresentationSchema,
	WorkbenchRevisionSchema,
	WorkbenchSnapshotReadIntentSchema,
	WorkbenchSnapshotSchema,
	WorkbenchWorkspaceSchema,
} from '../workbench-semantic-contract';

const schemaUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench.schema.json',
	import.meta.url,
);
const corpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-conformance-v1.json',
	import.meta.url,
);
/** The cases of `cause` on a launch failure, which arrived after the canonical corpus was sealed. */
const launchFailureCauseCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-launch-failure-cause-conformance-v1.json',
	import.meta.url,
);
/** The cases of a restore holding a terminal that had ended, which arrived after both corpora above. */
const endedBeforeRestartCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-ended-before-restart-conformance-v1.json',
	import.meta.url,
);
/** The `workbench-areas` cases: Panel contents and Workspace layouts. */
const areasCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-areas-conformance-v1.json',
	import.meta.url,
);
/** The `workbench-web-pages` cases: web contents and the Session's browser profiles. */
const webPagesCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-web-pages-conformance-v1.json',
	import.meta.url,
);
/** The `workbench-local-pages` cases: a web content that shows a file. */
const localPagesCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-local-pages-conformance-v1.json',
	import.meta.url,
);
/** The `workbench-processes` cases: the page of ports and processes in a Panel. */
const processesContentCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-processes-content-conformance-v1.json',
	import.meta.url,
);
/** The `workbench-usage` cases: the usage page in a Panel. */
const usageContentCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-usage-content-conformance-v1.json',
	import.meta.url,
);
/** The `agent-drafts` cases: a Presentation that holds an Agent's start in place of a terminal. */
const agentDraftCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-agent-draft-conformance-v1.json',
	import.meta.url,
);
/** The `agent-new-conversation` cases: the Agent a draft's start runs in its terminal. */
const newConversationCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-new-conversation-conformance-v1.json',
	import.meta.url,
);
/** The `agent-conversation-title` cases: the title of the conversation a terminal's Agent holds. */
const conversationTitleCorpusUrl = new URL(
	'../../../../../schemas/workbench/v1/workbench-conversation-title-conformance-v1.json',
	import.meta.url,
);

const MAXIMUM_DIRECTORIES = 256 * 256;
const jsonObjectSchema = z.record(z.string(), z.unknown());
const corpusSchema = z.strictObject({
	contractVersion: z.literal(1),
	documents: z.record(z.string().min(1), z.unknown()),
	invalidDocuments: z.array(
		z.strictObject({
			boundary: z.enum(['schema', 'semantic']),
			name: z.string().min(1),
			value: z.unknown(),
		}),
	),
	// `crates/workbench-protocol` applies deltas; no TypeScript Client reads them.
	transitions: z.array(z.unknown()),
	validDocuments: z.array(z.string().min(1)),
});

async function readContractArtifacts() {
	const [
		schemaText,
		corpusText,
		launchFailureCauseText,
		endedBeforeRestartText,
		areasText,
		webPagesText,
		localPagesText,
		processesContentText,
		usageContentText,
		agentDraftText,
		newConversationText,
		conversationTitleText,
	] = await Promise.all([
		readFile(schemaUrl, 'utf8'),
		readFile(corpusUrl, 'utf8'),
		readFile(launchFailureCauseCorpusUrl, 'utf8'),
		readFile(endedBeforeRestartCorpusUrl, 'utf8'),
		readFile(areasCorpusUrl, 'utf8'),
		readFile(webPagesCorpusUrl, 'utf8'),
		readFile(localPagesCorpusUrl, 'utf8'),
		readFile(processesContentCorpusUrl, 'utf8'),
		readFile(usageContentCorpusUrl, 'utf8'),
		readFile(agentDraftCorpusUrl, 'utf8'),
		readFile(newConversationCorpusUrl, 'utf8'),
		readFile(conversationTitleCorpusUrl, 'utf8'),
	]);
	const corpus = corpusSchema.parse(JSON.parse(corpusText));
	return {
		corpora: [
			corpus,
			corpusSchema.parse(JSON.parse(launchFailureCauseText)),
			corpusSchema.parse(JSON.parse(endedBeforeRestartText)),
			corpusSchema.parse(JSON.parse(areasText)),
			corpusSchema.parse(JSON.parse(webPagesText)),
			corpusSchema.parse(JSON.parse(localPagesText)),
			corpusSchema.parse(JSON.parse(processesContentText)),
			corpusSchema.parse(JSON.parse(usageContentText)),
			corpusSchema.parse(JSON.parse(agentDraftText)),
			corpusSchema.parse(JSON.parse(newConversationText)),
			corpusSchema.parse(JSON.parse(conversationTitleText)),
		],
		corpus,
		schema: jsonObjectSchema.parse(JSON.parse(schemaText)),
	};
}

function resolveDocument(documents: Readonly<Record<string, unknown>>, name: string): unknown {
	const value = documents[name];
	if (value === undefined) throw new Error(`Missing Workbench conformance document: ${name}`);
	return value;
}

/** The original projection document union, which admits only this intent, snapshots and deltas. */
const documentSchema = z.union([
	WorkbenchSnapshotReadIntentSchema,
	WorkbenchSnapshotSchema,
	WorkbenchDeltaSchema,
]);

/** Navigation holding no Workspace needs no Terminal Context to form a complete snapshot. */
function admitsNavigation(navigation: unknown): boolean {
	return WorkbenchSnapshotSchema.safeParse({
		kind: 'workbench.snapshot',
		navigation,
		protocolVersion: 1,
		revision: '1',
		sessionId: '11111111111111111111111111111111',
		terminalContexts: [],
	}).success;
}

function isCanonicalUint64(value: string): boolean {
	if (!/^(?:0|[1-9][0-9]{0,19})$/u.test(value)) return false;
	try {
		return BigInt(value) <= 18_446_744_073_709_551_615n;
	} catch {
		return false;
	}
}

function opaqueIdentity(value: number): string {
	return value.toString(16).padStart(32, '0');
}

function panel(depth: number, identity: { next: number }): unknown {
	if (depth === 1) {
		const panelId = opaqueIdentity(identity.next);
		identity.next += 1;
		const presentationId = opaqueIdentity(identity.next);
		identity.next += 1;
		return {
			childPresentations: [],
			kind: 'panel',
			panelId,
			primaryPresentation: { customLabel: null, binding: null, label: 'Terminal', presentationId },
		};
	}
	const splitId = opaqueIdentity(identity.next);
	identity.next += 1;
	const firstSlotId = opaqueIdentity(identity.next);
	identity.next += 1;
	const secondSlotId = opaqueIdentity(identity.next);
	identity.next += 1;
	return {
		children: [
			{ node: panel(depth - 1, identity), slotId: firstSlotId },
			{ node: panel(1, identity), slotId: secondSlotId },
		],
		kind: 'split',
		orientation: 'horizontal',
		splitId,
	};
}

function snapshotWithPanelDepth(depth: number): unknown {
	return {
		kind: 'workbench.snapshot',
		navigation: {
			directories: [],
			workspaces: [
				{
					workspaceId: '22222222222222222222222222222222',
					terminalContextId: '33333333333333333333333333333333',
					label: 'Workspace',
					projectId: null,
					primaryDirectoryId: null,
				},
			],
			projects: [],
		},
		protocolVersion: 1,
		revision: '1',
		sessionId: '11111111111111111111111111111111',
		terminalContexts: [
			{
				groups: [],
				tabs: [
					{
						groupId: null,
						label: 'Terminal',
						pinned: true,
						root: panel(depth, { next: 100 }),
						tabId: '88888888888888888888888888888888',
					},
				],
				terminalContextId: '33333333333333333333333333333333',
			},
		],
	};
}

describe('Workbench cross-language semantic contract', () => {
	it('keeps the JSON Schema oracle and TypeScript binding aligned on the canonical corpus', async () => {
		const { corpora, schema } = await readContractArtifacts();
		const ajv = new Ajv2020({ allErrors: true, strict: true });
		ajv.addFormat('orchbee-uint64', { type: 'string', validate: isCanonicalUint64 });
		const validateSchema = ajv.compile(schema);

		for (const corpus of corpora) {
			for (const name of corpus.validDocuments) {
				const value = resolveDocument(corpus.documents, name);
				const schemaAccepted = validateSchema(value);
				expect({ name, schemaAccepted }).toEqual({ name, schemaAccepted: true });
				expect({
					bindingAccepted: documentSchema.safeParse(value).success,
					name,
				}).toEqual({ bindingAccepted: true, name });
			}

			for (const fixture of corpus.invalidDocuments.filter(
				({ boundary }) => boundary === 'schema',
			)) {
				const schemaAccepted = validateSchema(fixture.value);
				expect({ name: fixture.name, schemaAccepted }).toEqual({
					name: fixture.name,
					schemaAccepted: false,
				});
			}
			for (const fixture of corpus.invalidDocuments) {
				expect({
					bindingAccepted: documentSchema.safeParse(fixture.value).success,
					name: fixture.name,
				}).toEqual({ bindingAccepted: false, name: fixture.name });
			}
		}
	});

	it('uses exact identity, revision, strictness, and immutable-value boundaries', async () => {
		const { corpus } = await readContractArtifacts();
		const snapshot = WorkbenchSnapshotSchema.parse(
			resolveDocument(corpus.documents, 'snapshot-full-r2'),
		);

		expect(SessionIdSchema.safeParse('11111111111111111111111111111111').success).toBe(true);
		expect(SessionIdSchema.safeParse('00000000000000000000000000000000').success).toBe(false);
		expect(WorkbenchRevisionSchema.safeParse('18446744073709551615').success).toBe(true);
		expect(WorkbenchRevisionSchema.safeParse('18446744073709551616').success).toBe(false);
		expect(Object.isFrozen(snapshot)).toBe(true);
		expect(Object.isFrozen(snapshot.navigation)).toBe(true);
		expect(Object.isFrozen(snapshot.terminalContexts)).toBe(true);
		expect(Object.isFrozen(snapshot.terminalContexts[0]?.tabs)).toBe(true);
		expect(
			WorkbenchSnapshotReadIntentSchema.safeParse({
				kind: 'workbench.snapshot.read',
				protocolVersion: 1,
				requestId: '22222222222222222222222222222222',
				transport: 'ipc',
			}).success,
		).toBe(false);
	});

	it('publishes byte caps independently from decoded value validation', () => {
		expect(WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES).toBe(16 * 1024);
		expect(WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES).toBe(1024 * 1024);
		expect(WorkbenchSnapshotSchema.safeParse(null).success).toBe(false);
		expect(WorkbenchDeltaSchema.safeParse(null).success).toBe(false);
	});

	it('enforces Unicode labels and collection and tree boundaries', () => {
		const presentation = {
			customLabel: null,
			binding: null,
			label: '😀'.repeat(512),
			presentationId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
		};
		expect(WorkbenchPresentationSchema.safeParse(presentation).success).toBe(true);
		expect(
			WorkbenchPresentationSchema.safeParse({ ...presentation, label: '😀'.repeat(513) }).success,
		).toBe(false);

		const projects = Array.from({ length: 256 }, (_value, index) => ({
			label: `Project ${index + 1}`,
			projectId: opaqueIdentity(index + 1),
		}));
		expect(
			admitsNavigation({
				directories: [],
				workspaces: [],
				projects,
			}),
		).toBe(true);
		expect(
			admitsNavigation({
				directories: [],
				workspaces: [],
				projects: [...projects, { label: 'Overflow', projectId: opaqueIdentity(257) }],
			}),
		).toBe(false);

		const change = {
			kind: 'terminal-context-removed',
			terminalContextId: '33333333333333333333333333333333',
		};
		const delta = {
			baseRevision: '1',
			changes: Array.from({ length: 1024 }, () => change),
			kind: 'workbench.delta',
			protocolVersion: 1,
			revision: '2',
			sessionId: '11111111111111111111111111111111',
		};
		expect(WorkbenchDeltaSchema.safeParse(delta).success).toBe(true);
		expect(
			WorkbenchDeltaSchema.safeParse({ ...delta, changes: [...delta.changes, change] }).success,
		).toBe(false);
		expect(WorkbenchPanelNodeSchema.safeParse(panel(16, { next: 100 })).success).toBe(true);
		expect(WorkbenchSnapshotSchema.safeParse(snapshotWithPanelDepth(16)).success).toBe(true);
		expect(WorkbenchSnapshotSchema.safeParse(snapshotWithPanelDepth(17)).success).toBe(false);
	});

	it('enforces global Directory capacity and required-nullable Workspace fields', () => {
		const directory = (value: number) => ({
			directoryId: opaqueIdentity(value),
			path: '/',
			workerId: opaqueIdentity(1),
		});
		const directories = Array.from({ length: MAXIMUM_DIRECTORIES }, (_, index) =>
			directory(index + 1),
		);
		const navigation = {
			directories,
			projects: [],
			workspaces: [],
		};
		expect(admitsNavigation(navigation)).toBe(true);
		expect(
			admitsNavigation({
				...navigation,
				directories: [...directories, directory(MAXIMUM_DIRECTORIES + 1)],
			}),
		).toBe(false);
		const workspace = {
			workspaceId: opaqueIdentity(2),
			label: 'Main',
			projectId: null,
			primaryDirectoryId: null,
			terminalContextId: opaqueIdentity(3),
		};
		expect(WorkbenchWorkspaceSchema.safeParse(workspace).success).toBe(true);
		const { projectId: _project, ...missingProject } = workspace;
		const { primaryDirectoryId: _directory, ...missingDirectory } = workspace;
		expect(WorkbenchWorkspaceSchema.safeParse(missingProject).success).toBe(false);
		expect(WorkbenchWorkspaceSchema.safeParse(missingDirectory).success).toBe(false);
		expect(WorkbenchDirectoryPathSchema.safeParse('/' + '🐝'.repeat(1023)).success).toBe(true);
		expect(WorkbenchDirectoryPathSchema.safeParse('/' + '🐝'.repeat(1024)).success).toBe(false);
		expect(WorkbenchDirectoryPathSchema.safeParse('relative/path').success).toBe(false);
		expect(WorkbenchDirectoryPathSchema.safeParse('/nul\0path').success).toBe(false);
	});
});
