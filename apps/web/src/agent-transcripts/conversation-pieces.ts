import type {
	AgentConversation,
	ConversationEntry,
	ConversationItem,
	ConversationSeparator,
	ConversationTurn,
} from '../agent-conversation-model';
import type { ConversationHeader, ConversationPiece } from './transcript-protocol';

/**
 * How many items one message between threads carries, which keeps the time the page takes to receive
 * it well under one frame.
 */
const ITEMS_PER_BATCH = 600;

/**
 * A conversation's entries as batches of pieces, each sent as one message. `places` says of each entry
 * where the page has it among those it holds, and null for one it does not hold; without it all are
 * sent.
 */
export function conversationPieceBatches(
	entries: readonly ConversationEntry[],
	places: readonly (number | null)[] = [],
): ConversationPiece[][] {
	const batches: ConversationPiece[][] = [];
	let batch: ConversationPiece[] = [];
	let weight = 0;
	const push = (piece: ConversationPiece, pieceWeight: number): void => {
		batch.push(piece);
		weight += pieceWeight;
		if (weight < ITEMS_PER_BATCH) return;
		batches.push(batch);
		batch = [];
		weight = 0;
	};
	const pushTurn = (turn: ConversationTurn, rewound: boolean): void => {
		const first = turn.items.slice(0, ITEMS_PER_BATCH);
		push({ kind: 'turn', rewound, turn: { ...turn, items: first } }, first.length + 1);
		for (let start = ITEMS_PER_BATCH; start < turn.items.length; start += ITEMS_PER_BATCH) {
			const items = turn.items.slice(start, start + ITEMS_PER_BATCH);
			push({ items, kind: 'items' }, items.length);
		}
	};
	for (const [index, entry] of entries.entries()) {
		const place = places[index] ?? null;
		if (place !== null) {
			const last = batch.at(-1);
			if (last?.kind === 'held' && last.to === place) {
				batch[batch.length - 1] = { ...last, to: place + 1 };
			} else push({ from: place, kind: 'held', to: place + 1 }, 1);
			continue;
		}
		if (entry.kind === 'turn') {
			pushTurn(entry, false);
			continue;
		}
		push({ kind: 'separator', separator: { ...entry, turns: [] } }, 1);
		for (const turn of entry.turns) pushTurn(turn, true);
	}
	if (batch.length > 0) batches.push(batch);
	return batches;
}

interface DraftTurn {
	readonly turn: ConversationTurn;
	readonly items: ConversationItem[];
}

interface DraftSeparator {
	readonly separator: ConversationSeparator;
	readonly turns: DraftTurn[];
}

/** Entries as the page holds them. */
interface HeldEntries {
	readonly held: readonly ConversationEntry[];
}

/** Puts a conversation back together from the pieces another thread sent. */
export class ConversationPieceAssembler {
	readonly #header: ConversationHeader;
	readonly #entries: (DraftSeparator | DraftTurn | HeldEntries)[] = [];
	/** The entries the page holds already, which pieces name by their places. */
	readonly #held: readonly ConversationEntry[];
	#separator: DraftSeparator | null = null;
	#turn: DraftTurn | null = null;

	constructor(header: ConversationHeader, held: readonly ConversationEntry[] = []) {
		this.#header = header;
		this.#held = held;
	}

	add(pieces: readonly ConversationPiece[]): void {
		for (const piece of pieces) {
			switch (piece.kind) {
				case 'held':
					this.#entries.push({ held: this.#held.slice(piece.from, piece.to) });
					this.#separator = null;
					this.#turn = null;
					break;
				case 'separator': {
					const separator: DraftSeparator = { separator: piece.separator, turns: [] };
					this.#entries.push(separator);
					this.#separator = separator;
					this.#turn = null;
					break;
				}
				case 'turn': {
					const turn: DraftTurn = { items: [...piece.turn.items], turn: piece.turn };
					if (piece.rewound && this.#separator !== null) this.#separator.turns.push(turn);
					else {
						this.#entries.push(turn);
						this.#separator = null;
					}
					this.#turn = turn;
					break;
				}
				case 'items':
					this.#turn?.items.push(...piece.items);
					break;
			}
		}
	}

	finish(): AgentConversation {
		const turnOf = ({ items, turn }: DraftTurn): ConversationTurn => ({ ...turn, items });
		const entries = this.#entries.flatMap((entry): readonly ConversationEntry[] => {
			if ('held' in entry) return entry.held;
			if ('separator' in entry) {
				return [{ ...entry.separator, turns: entry.turns.map(turnOf) }];
			}
			return [turnOf(entry)];
		});
		return { ...this.#header, entries };
	}
}
