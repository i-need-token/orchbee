import { z } from 'zod';
import { graphicsBase64Bytes } from './workbench-graphics-image-contract';
import { WorkbenchClientIdSchema } from './workbench-client-view-contract';
import {
	SessionIdSchema,
	TerminalPresentationIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchBrowserProfileIdSchema,
	WorkbenchContentIdSchema,
	WorkbenchMachineIdSchema,
	WorkbenchPlacementSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchWebContentFileUrlSchema,
	WorkbenchWebContentOpenerSchema,
	WorkbenchWebContentProfileChoiceSchema,
	WorkbenchWebContentProfileSchema,
	WorkbenchWebContentTitleSchema,
	WorkbenchWebContentUrlSchema,
} from './workbench-semantic-contract';

/**
 * A bound above the longest request that carries a page address or text for a page:
 * `content.web.open`, `content.web.update`, a Peek or a `workbench.page-operation`.
 */
export const WORKBENCH_MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES = 32 * 1024;
/** A bound above the longest `workbench.pages.result`. */
export const WORKBENCH_MAXIMUM_ENCODED_PAGES_RESULT_BYTES = 4 * 1024 * 1024;
const MAXIMUM_PAGE_SCREENSHOT_BYTES = 16 * 1024 * 1024;
/**
 * A bound above the longest `workbench.page-operation.result`: a screenshot at its largest, in
 * base64, with what the page raised meanwhile.
 */
export const WORKBENCH_MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES =
	Math.ceil(MAXIMUM_PAGE_SCREENSHOT_BYTES / 3) * 4 + 64 * 1024;
/** A bound above the longest `workbench.page-host` request: an answer with the longest outcome. */
export const WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES =
	WORKBENCH_MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES + 1024;
/** A bound above the longest `workbench.page-host.result`: an inbox at its fullest. */
export const WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES = 2 * 1024 * 1024;

const MAXIMUM_REGISTERED_PAGES = 1024;
const MAXIMUM_PEEK_PAGES = 64;
const MAXIMUM_PAGE_TIMEOUT_MS = 600_000;
const MAXIMUM_PAGE_INPUT_TEXT_BYTES = 8 * 1024;
const MAXIMUM_PAGE_SELECT_VALUES = 64;
const MAXIMUM_PAGE_READ_BYTES = 1024 * 1024;
const MAXIMUM_PAGE_CONSOLE_ENTRIES = 500;
const MAXIMUM_PAGE_CONSOLE_TEXT_BYTES = 2 * 1024;
const MAXIMUM_PAGE_SCREENSHOT_EXTENT = 16_384;
const MAXIMUM_PAGE_HOST_ENTRIES = 64;
const MAXIMUM_BROWSER_PROFILES = 64;
const MAXIMUM_PAGE_RAISED = 16;
const MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES = 2 * 1024;

const utf8Bytes = (value: string) => new TextEncoder().encode(value).byteLength;
/** A lone surrogate, which no independent binding decodes. */
const loneSurrogate = /[\uD800-\uDFFF]/u;

/** One load of a page: canonical nonzero decimal text. */
const PageLoadIdSchema = WorkbenchRevisionSchema.refine((value) => value !== '0');

const PageStateSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('placed') }).readonly(),
	z.strictObject({ kind: z.literal('waiting-for-desktop') }).readonly(),
	z.strictObject({ kind: z.literal('loading'), loadId: PageLoadIdSchema }).readonly(),
	z.strictObject({ kind: z.literal('ready'), loadId: PageLoadIdSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: z.enum([
				'unreachable',
				'machine-disconnected',
				'certificate',
				'crashed',
				'unresponsive',
			]),
			loadId: PageLoadIdSchema.optional(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('closed') }).readonly(),
]);

/** An operator's name: as a browser profile's name, without the reserved names. */
const PageOperatorNameSchema = z
	.string()
	.min(1)
	.refine((value) => utf8Bytes(value) <= 128, "An operator's name exceeds the UTF-8 byte limit")
	.refine(
		(value) =>
			!/[\p{Cc}\u2028\u2029\uD800-\uDFFF]/u.test(value) && !/^[\s\uFEFF]|[\s\uFEFF]$/u.test(value),
		"An operator's name holds no control characters, line breaks or surrounding whitespace",
	);

const PageOperatorSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('terminal'),
			presentationId: TerminalPresentationIdSchema,
			name: PageOperatorNameSchema,
			machine: WorkbenchMachineIdSchema.optional(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('external') }).readonly(),
]);

const PeekPageSchema = z
	.strictObject({
		clientId: WorkbenchClientIdSchema,
		machine: WorkbenchPlacementSchema,
		opener: WorkbenchWebContentOpenerSchema.optional(),
		profile: WorkbenchWebContentProfileSchema,
		title: WorkbenchWebContentTitleSchema,
		url: WorkbenchWebContentUrlSchema.optional(),
	})
	.readonly();

const RegisteredPageSchema = z
	.strictObject({
		contentId: WorkbenchContentIdSchema,
		confirmsLeaving: z.boolean(),
		debugConnection: z.boolean(),
		operator: PageOperatorSchema.optional(),
		peek: PeekPageSchema.optional(),
		state: PageStateSchema,
	})
	.readonly();

/** The Session's live pages, in content identity order, each once. */
const PageRegistrySchema = z
	.strictObject({
		revision: WorkbenchRevisionSchema.refine((value) => value !== '0'),
		desktop: z.enum(['running', 'not-running', 'elsewhere']),
		pages: z.array(RegisteredPageSchema).max(MAXIMUM_REGISTERED_PAGES).readonly(),
	})
	.refine(
		({ pages }) =>
			pages.filter((page) => page.peek !== undefined).length <= MAXIMUM_PEEK_PAGES &&
			pages.every(
				(page, index) => index === 0 || (pages[index - 1]?.contentId ?? '') < page.contentId,
			),
		'A registry lists at most 64 Peek pages, each page once in content identity order',
	)
	.readonly();

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};

export const PagesRequestSchema = z
	.strictObject({ ...identity, kind: z.literal('workbench.pages') })
	.readonly();
export const PagesResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.pages.result'),
		outcome: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('current'), registry: PageRegistrySchema }).readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					reason: z.enum(['agent-pages-disabled', 'denied', 'unavailable']),
				})
				.readonly(),
		]),
	})
	.readonly();

/** Text an input sends or a wait looks for, without control characters but tab and line breaks. */
const PageInputTextSchema = z
	.string()
	.refine(
		(value) => utf8Bytes(value) <= MAXIMUM_PAGE_INPUT_TEXT_BYTES,
		"A page input's text exceeds the UTF-8 byte limit",
	)
	.refine(
		(value) => !/[^\P{Cc}\t\n\r]|[\uD800-\uDFFF]/u.test(value),
		"A page input's text holds no control characters but tab and line breaks",
	);
/** An element reference `@eN` of a read, by its number. */
const PageElementSchema = z.number().int().min(1).max(4_294_967_295);
/** A key or key combination, such as `Enter` or `Control+a`. */
const PageKeySchema = z.string().regex(/^[!-~]{1,64}$/u);

const PageInputSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('click'), element: PageElementSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('fill'),
			element: PageElementSchema,
			text: PageInputTextSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('type'),
			element: PageElementSchema.optional(),
			text: PageInputTextSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('key'),
			element: PageElementSchema.optional(),
			key: PageKeySchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('hover'), element: PageElementSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('select'),
			element: PageElementSchema,
			values: z
				.array(PageInputTextSchema)
				.min(1)
				.max(MAXIMUM_PAGE_SELECT_VALUES)
				.refine(
					(values) =>
						values.reduce((total, value) => total + utf8Bytes(value), 0) <=
						MAXIMUM_PAGE_INPUT_TEXT_BYTES,
					"A select's values exceed the UTF-8 byte limit together",
				)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('scroll'),
			element: PageElementSchema.optional(),
			direction: z.enum(['up', 'down', 'left', 'right']),
		})
		.readonly(),
]);

const PageOperationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('read'), source: z.enum(['snapshot', 'text', 'console']) })
		.readonly(),
	z.strictObject({ kind: z.literal('screenshot') }).readonly(),
	z.strictObject({ kind: z.literal('send'), input: PageInputSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('navigate'),
			to: z.discriminatedUnion('kind', [
				z.strictObject({ kind: z.literal('url'), url: WorkbenchWebContentUrlSchema }).readonly(),
				// A file of the page's machine, for a Server that lists `workbench-local-pages`.
				z
					.strictObject({ kind: z.literal('file'), fileUrl: WorkbenchWebContentFileUrlSchema })
					.readonly(),
				z.strictObject({ kind: z.literal('back') }).readonly(),
				z.strictObject({ kind: z.literal('forward') }).readonly(),
				z.strictObject({ kind: z.literal('reload') }).readonly(),
			]),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('wait'),
			until: z.discriminatedUnion('kind', [
				z.strictObject({ kind: z.literal('load') }).readonly(),
				z.strictObject({ kind: z.literal('text'), text: PageInputTextSchema }).readonly(),
				z.strictObject({ kind: z.literal('url'), pattern: PageInputTextSchema }).readonly(),
			]),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('cdp-start') }).readonly(),
	z.strictObject({ kind: z.literal('cdp-close') }).readonly(),
]);

export const PageOperationRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.page-operation'),
		contentId: WorkbenchContentIdSchema,
		caller: z.strictObject({ presentationId: TerminalPresentationIdSchema }).readonly().optional(),
		timeoutMs: z.number().int().min(1).max(MAXIMUM_PAGE_TIMEOUT_MS),
		operation: PageOperationSchema,
	})
	.readonly();

const PageReadTextSchema = z
	.string()
	.refine(
		(value) => utf8Bytes(value) <= MAXIMUM_PAGE_READ_BYTES && !loneSurrogate.test(value),
		"A page read's text exceeds the UTF-8 byte limit",
	);

const PageOperationOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('snapshot'),
			loadId: PageLoadIdSchema,
			text: PageReadTextSchema,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('text'), loadId: PageLoadIdSchema, text: PageReadTextSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('console'),
			loadId: PageLoadIdSchema,
			entries: z
				.array(
					z
						.strictObject({
							level: z.enum(['error', 'warning']),
							text: z
								.string()
								.refine(
									(value) =>
										utf8Bytes(value) <= MAXIMUM_PAGE_CONSOLE_TEXT_BYTES &&
										!loneSurrogate.test(value),
									"A console entry's text exceeds the UTF-8 byte limit",
								),
						})
						.readonly(),
				)
				.max(MAXIMUM_PAGE_CONSOLE_ENTRIES)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('screenshot'),
			loadId: PageLoadIdSchema,
			mediaType: z.literal('image/png'),
			width: z.number().int().min(1).max(MAXIMUM_PAGE_SCREENSHOT_EXTENT),
			height: z.number().int().min(1).max(MAXIMUM_PAGE_SCREENSHOT_EXTENT),
			dataBase64: z.string().refine((value) => {
				const bytes = graphicsBase64Bytes(value);
				return bytes !== null && bytes >= 1 && bytes <= MAXIMUM_PAGE_SCREENSHOT_BYTES;
			}, 'A screenshot is canonical base64 of at most 16 MiB'),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('done') }).readonly(),
	z
		.strictObject({
			kind: z.literal('debug-connection'),
			endpoint: z
				.string()
				.max(2048)
				.regex(/^ws:\/\/127\.0\.0\.1:[!-~]*$/u),
			token: z.string().regex(/^[A-Za-z0-9_-]{16,256}$/u),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: z.enum([
				'content-unavailable',
				'element-stale',
				'auth-required',
				'page-unsaved',
				'page-failed',
				'element-not-actionable',
				'input-invalid',
				'dialog-open',
				'desktop-not-running',
				'desktop-elsewhere',
				'timed-out',
				'outcome-unknown',
				'agent-pages-disabled',
				'denied',
				'unavailable',
			]),
			cause: z.enum(['hidden', 'disabled', 'covered']).optional(),
		})
		.refine(
			({ reason, cause }) => (cause !== undefined) === (reason === 'element-not-actionable'),
			'An element that could not be acted on, and it alone, carries its cause',
		)
		.readonly(),
]);

/** What a page raised while an operation ran, in order: the first ones. */
const PageRaisedSchema = z
	.array(
		z.discriminatedUnion('kind', [
			z
				.strictObject({
					kind: z.literal('dialog'),
					dialog: z.enum(['alert', 'confirm', 'prompt']),
					message: z
						.string()
						.refine(
							(value) =>
								utf8Bytes(value) <= MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES && !loneSurrogate.test(value),
							"A dialog's message exceeds the UTF-8 byte limit",
						),
					answer: z.enum(['accepted', 'dismissed']),
				})
				.readonly(),
			z.strictObject({ kind: z.literal('file-chooser') }).readonly(),
		]),
	)
	.max(MAXIMUM_PAGE_RAISED)
	.readonly();

export const PageOperationResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.page-operation.result'),
		outcome: PageOperationOutcomeSchema,
		raised: PageRaisedSchema.optional(),
	})
	.readonly();

const PageHostActionSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('attach'),
			desktopProcessId: z.number().int().min(1).max(4_294_967_295),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('report'),
			contentId: WorkbenchContentIdSchema,
			state: PageStateSchema,
			confirmsLeaving: z.boolean(),
			debugConnection: z.boolean(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('answer'),
			operationId: WorkbenchRequestIdSchema,
			outcome: PageOperationOutcomeSchema,
			raised: PageRaisedSchema.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('unloaded'),
			unloadId: WorkbenchRequestIdSchema,
			unloaded: z.boolean(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('reloaded'), reloadId: WorkbenchRequestIdSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('register-peek'),
			clientId: WorkbenchClientIdSchema,
			url: WorkbenchWebContentUrlSchema,
			machine: WorkbenchPlacementSchema,
			profile: WorkbenchWebContentProfileChoiceSchema,
			opener: WorkbenchWebContentOpenerSchema.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('update-peek'),
			contentId: WorkbenchContentIdSchema,
			url: WorkbenchWebContentUrlSchema.optional(),
			title: WorkbenchWebContentTitleSchema.optional(),
		})
		.refine(
			({ url, title }) => url !== undefined || title !== undefined,
			'An update names what changed',
		)
		.readonly(),
	z.strictObject({ kind: z.literal('end-peek'), contentId: WorkbenchContentIdSchema }).readonly(),
	z
		.strictObject({ kind: z.literal('detach'), reason: z.enum(['session-switched', 'quitting']) })
		.readonly(),
]);

export const PageHostRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.page-host'),
		action: PageHostActionSchema,
	})
	.readonly();

const uniqueBy = <Entry>(entries: readonly Entry[], key: (entry: Entry) => string) =>
	new Set(entries.map(key)).size === entries.length;

const PageHostInboxSchema = z
	.strictObject({
		revision: WorkbenchRevisionSchema.refine((value) => value !== '0'),
		operations: z
			.array(
				z
					.strictObject({
						operationId: WorkbenchRequestIdSchema,
						contentId: WorkbenchContentIdSchema,
						operator: PageOperatorSchema,
						timeoutMs: z.number().int().min(1).max(MAXIMUM_PAGE_TIMEOUT_MS),
						operation: PageOperationSchema,
					})
					.readonly(),
			)
			.max(MAXIMUM_PAGE_HOST_ENTRIES)
			.refine((operations) => uniqueBy(operations, (operation) => operation.operationId))
			.readonly(),
		unloads: z
			.array(
				z
					.strictObject({ unloadId: WorkbenchRequestIdSchema, contentId: WorkbenchContentIdSchema })
					.readonly(),
			)
			.max(MAXIMUM_PAGE_HOST_ENTRIES)
			.refine((unloads) => uniqueBy(unloads, (unload) => unload.unloadId))
			.readonly(),
		reloads: z
			.array(
				z
					.strictObject({ reloadId: WorkbenchRequestIdSchema, contentId: WorkbenchContentIdSchema })
					.readonly(),
			)
			.max(MAXIMUM_PAGE_HOST_ENTRIES)
			.refine((reloads) => uniqueBy(reloads, (reload) => reload.reloadId))
			.readonly(),
		// The named profiles being deleted, whose logins the page host clears on every machine.
		profileClears: z
			.array(WorkbenchBrowserProfileIdSchema)
			.max(MAXIMUM_BROWSER_PROFILES)
			.refine((profiles) => uniqueBy(profiles, (profile) => profile))
			.readonly(),
		// While it is false, the page host closes every debug connection and opens none.
		agentPages: z.boolean(),
	})
	.readonly();

export const PageHostResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.page-host.result'),
		outcome: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('attached'), inbox: PageHostInboxSchema }).readonly(),
			z.strictObject({ kind: z.literal('accepted') }).readonly(),
			z
				.strictObject({
					kind: z.literal('peek-registered'),
					contentId: WorkbenchContentIdSchema,
					profile: WorkbenchWebContentProfileSchema,
				})
				.readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					reason: z.enum([
						'denied',
						'unavailable',
						'busy',
						'not-attached',
						'content-unavailable',
						'entry-unavailable',
					]),
				})
				.readonly(),
		]),
	})
	.readonly();
