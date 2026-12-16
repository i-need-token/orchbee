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

/** A conversation's entries as batches of pieces, each sent as one message. */
export function conversationPieceBatches(
	entries: readonly ConversationEntry[],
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
	for (const entry of entries) {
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

/** Puts a conversation back together from the pieces another thread sent. */
export class ConversationPieceAssembler {
	readonly #header: ConversationHeader;
	readonly #entries: (DraftSeparator | DraftTurn)[] = [];
	/** The entries the conversation before had too, which the pieces follow. */
	readonly #kept: readonly ConversationEntry[];
	#separator: DraftSeparator | null = null;
	#turn: DraftTurn | null = null;

	constructor(header: ConversationHeader, kept: readonly ConversationEntry[] = []) {
		this.#header = header;
		this.#kept = kept;
	}

	add(pieces: readonly ConversationPiece[]): void {
		for (const piece of pieces) {
			switch (piece.kind) {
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
		const entries = this.#entries.map((entry): ConversationEntry => {
			if ('separator' in entry) {
				return { ...entry.separator, turns: entry.turns.map(turnOf) };
			}
			return turnOf(entry);
		});
		return { ...this.#header, entries: [...this.#kept, ...entries] };
	}
}
