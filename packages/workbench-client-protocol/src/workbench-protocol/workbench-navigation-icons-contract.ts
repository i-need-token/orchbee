import { z } from 'zod';
import {
	SessionIdSchema,
	WorkbenchProjectIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchWorkspaceIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';

/**
 * A `choose` whose picture passes its bound severalfold still reaches the Server, which answers it
 * with `image-too-large` instead of dropping the frame.
 */
export const WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES = 512 * 1024;
/** Every picture of a full Session as its base64 address, and a row for each Project and Workspace. */
export const WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES = 4 * 1024 * 1024;
/** The most bytes one picture decodes to. */
const MAXIMUM_IMAGE_BYTES = 128 * 1024;
/** The most bytes all pictures of one Session decode to together. */
const MAXIMUM_IMAGES_BYTES = 2 * 1024 * 1024;
/** The most bytes of the characters an icon shows. */
const MAXIMUM_LETTERS_BYTES = 64;
const utf8 = new TextEncoder();

/** How the address of a picture's data begins. No other media type, encoding or address is kept. */
const IMAGE_ADDRESS = /^data:image\/(?:png|webp);base64,/u;
const BASE64_DIGITS = /^[A-Za-z0-9+/]+$/u;

/** How many bytes a picture's address decodes to; null for an address no Server keeps. */
function imageBytes(source: string): number | null {
	const prefix = IMAGE_ADDRESS.exec(source)?.[0];
	if (prefix === undefined) return null;
	const text = source.slice(prefix.length);
	if (text.length % 4 !== 0) return null;
	const digits = text.replace(/={1,2}$/u, '');
	if (!BASE64_DIGITS.test(digits)) return null;
	return (text.length / 4) * 3 - (text.length - digits.length);
}

const revision = WorkbenchRevisionSchema.refine((value) => value !== '0');

/** A kept choice of what an icon shows, in the form the Server keeps. */
const NavigationIconPictureSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('letters'),
			/** The characters as the person typed them; left out, those of the name. */
			text: z
				.string()
				.min(1)
				.refine(
					(text) => utf8.encode(text).byteLength <= MAXIMUM_LETTERS_BYTES && !/\p{Cc}/u.test(text),
				)
				.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('symbol'),
			/** A name in the Client's own set of symbols; the Server checks its form only. */
			symbol: z
				.string()
				.max(48)
				.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('shape'),
			/** A drawn shape's code, which says the whole shape to a Client. */
			shape: z.string().regex(/^[a-z0-9]{1,32}$/u),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('image'),
			/** The address of the picture's data: PNG or WebP as base64 with its padding. */
			source: z.string().refine((source) => {
				const bytes = imageBytes(source);
				return bytes !== null && bytes <= MAXIMUM_IMAGE_BYTES;
			}),
		})
		.readonly(),
]);

/** A kept choice: at least one part. A part left out stays automatic. */
const NavigationIconChoiceSchema = z
	.strictObject({
		/** `#` and six lowercase hexadecimal digits. */
		color: z
			.string()
			.regex(/^#[0-9a-f]{6}$/u)
			.optional(),
		picture: NavigationIconPictureSchema.optional(),
	})
	.refine((choice) => choice.color !== undefined || choice.picture !== undefined)
	.readonly();

/**
 * A choice as a request carries it: the same shape with unchecked strings, so that the Server
 * answers one it does not keep with `invalid-choice` or `image-too-large`.
 */
const RequestedNavigationIconChoiceSchema = z
	.strictObject({
		color: z.string().optional(),
		picture: z
			.discriminatedUnion('kind', [
				z.strictObject({ kind: z.literal('letters'), text: z.string().optional() }).readonly(),
				z.strictObject({ kind: z.literal('symbol'), symbol: z.string() }).readonly(),
				z.strictObject({ kind: z.literal('shape'), shape: z.string() }).readonly(),
				z.strictObject({ kind: z.literal('image'), source: z.string() }).readonly(),
			])
			.optional(),
	})
	.readonly();

/** Whether every row's identity follows the one before it, so that each stands once. */
function ascending(identities: readonly string[]): boolean {
	return identities.every((identity, index) => {
		const earlier = identities[index - 1];
		return earlier === undefined || earlier < identity;
	});
}

const WorkbenchNavigationIconsSchema = z
	.strictObject({
		/** Starts at 1 with each Server process and advances on any change of the rows. */
		revision,
		/** In ascending order of `projectId`, each once. */
		projects: z
			.array(
				z
					.strictObject({ projectId: WorkbenchProjectIdSchema, choice: NavigationIconChoiceSchema })
					.readonly(),
			)
			.max(256)
			.refine((rows) => ascending(rows.map((row) => row.projectId)))
			.readonly(),
		/** In ascending order of `workspaceId`, each once. */
		workspaces: z
			.array(
				z
					.strictObject({
						workspaceId: WorkbenchWorkspaceIdSchema,
						choice: NavigationIconChoiceSchema,
					})
					.readonly(),
			)
			.max(1024)
			.refine((rows) => ascending(rows.map((row) => row.workspaceId)))
			.readonly(),
	})
	.refine((icons) => {
		let bytes = 0;
		for (const { choice } of [...icons.projects, ...icons.workspaces]) {
			if (choice.picture?.kind === 'image') bytes += imageBytes(choice.picture.source) ?? 0;
		}
		return bytes <= MAXIMUM_IMAGES_BYTES;
	})
	.readonly();
/** Every icon choice of one Session as the Server publishes them. */
export type WorkbenchNavigationIcons = z.output<typeof WorkbenchNavigationIconsSchema>;

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const NavigationIconsRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.navigation-icons'),
		action: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('current') }).readonly(),
			z
				.strictObject({
					kind: z.literal('choose'),
					target: z.discriminatedUnion('kind', [
						z
							.strictObject({ kind: z.literal('project'), projectId: WorkbenchProjectIdSchema })
							.readonly(),
						z
							.strictObject({
								kind: z.literal('workspace'),
								workspaceId: WorkbenchWorkspaceIdSchema,
							})
							.readonly(),
					]),
					/** Null, or a choice with no part, removes the choice. */
					choice: RequestedNavigationIconChoiceSchema.nullable(),
				})
				.readonly(),
		]),
	})
	.readonly();
export const NavigationIconsResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.navigation-icons.result'),
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({ kind: z.literal('current'), icons: WorkbenchNavigationIconsSchema })
				.readonly(),
			/** The choice is kept; `revision` is that of the choices holding it. */
			z.strictObject({ kind: z.literal('chosen'), revision }).readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					reason: z.enum([
						'denied',
						'unavailable',
						'not-found',
						'invalid-choice',
						'image-too-large',
						'full',
					]),
				})
				.readonly(),
		]),
	})
	.readonly();
