import type { ConversationEntry } from '../agent-conversation-model';

/** What the two hashes start with and multiply by, which keeps them apart. */
const SEEDS = [0xde_ad_be_ef, 0x41_c6_ce_57] as const;
const FACTORS = [2_654_435_761, 1_597_334_677] as const;

/**
 * A few characters that stand for a text, to tell whether another is the same without keeping either:
 * its length and two hashes of it of 32 bits each.
 */
export function textDigest(text: string): string {
	let one: number = SEEDS[0];
	let other: number = SEEDS[1];
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index);
		one = Math.imul(one ^ code, FACTORS[0]);
		other = Math.imul(other ^ code, FACTORS[1]);
	}
	// Mixed at the end, so that texts that differ in one place differ all over.
	const first =
		Math.imul(one ^ (one >>> 16), 2_246_822_507) ^ Math.imul(other ^ (other >>> 13), 3_266_489_909);
	const second =
		Math.imul(other ^ (other >>> 16), 2_246_822_507) ^
		Math.imul(first ^ (first >>> 13), 3_266_489_909);
	return [text.length, first >>> 0, second >>> 0].map((part) => part.toString(36)).join('.');
}

/** The digest of all an entry holds. */
export function entryDigest(entry: ConversationEntry): string {
	return textDigest(JSON.stringify(entry));
}

/** Stands for the digest of an entry that was cut since it was read, which is that of none. */
export const NO_DIGEST = '';

/** How long the text is that `digest` stands for. */
export function digestedLength(digest: string): number {
	return digest === NO_DIGEST ? 0 : Number.parseInt(digest, 36);
}

/** For each of `digests`, its place among the `held` ones; null for one that is not there. */
export function heldPlaces(
	digests: readonly string[],
	held: readonly string[],
): readonly (number | null)[] {
	const places = new Map(held.map((digest, place) => [digest, place]));
	return digests.map((digest) => places.get(digest) ?? null);
}
