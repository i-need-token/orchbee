import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type { ConversationTurn } from '../agent-conversation-model';
import { scenarioDraft, scenarioSend } from './composer-scenario-agent';
import { CAPABLE, claudeControls } from './composer-scenario-data';
import type { PreviewScenario } from './preview-scenario';
import {
	scenarioActivity,
	scenarioAnswer,
	scenarioConversation,
	scenarioSnapshot,
	scenarioTurn,
} from './scenario-builders';

const FLOW_ANSWER = `Checkout takes four steps, and a declined card goes back to payment:

\`\`\`mermaid
flowchart LR
    cart[Cart] --> address[Shipping address]
    address --> payment{Payment}
    payment -->|accepted| paid([Paid order])
    payment -->|declined| retry[再试一次]
    retry --> payment
\`\`\`

The order goes through these states:

\`\`\`mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Paid: payment accepted
    Pending --> Cancelled: timed out
    Paid --> Shipped
    Shipped --> [*]
    Cancelled --> [*]
\`\`\`

Where a checkout's time goes:

\`\`\`mermaid
pie title Time per step
    "Address" : 42
    "Payment" : 31
    "Review" : 17
    "Confirmation" : 10
\`\`\`
`;

const MODEL_ANSWER = `The cart's classes:

\`\`\`mermaid
classDiagram
    class Cart {
        +items: CartItem[]
        +total() Money
    }
    class CartItem {
        +sku: string
        +quantity: number
    }
    class Order {
        +status: OrderStatus
        +pay() void
    }
    Cart "1" *-- "many" CartItem
    Cart ..> Order : becomes
\`\`\`

The branches the work went through:

\`\`\`mermaid
gitGraph
    commit id: "cart"
    branch payments
    commit id: "address"
    commit id: "card"
    checkout main
    merge payments
    commit id: "release"
\`\`\`

This one has a mistake in it:

\`\`\`mermaid
flowchart LR
    cart[Cart --> payment
\`\`\`
`;

/** The answer of the turn under way as the Agent writes it, step by step; its diagram is closed in the third. */
const SEQUENCE_ANSWER = [
	`The calls go like this:

\`\`\`mermaid
sequenceDiagram
    participant C as Cart
    participant S as Server
`,
	`    participant P as Payment provider
    C->>S: POST /checkout
    S->>P: Charge the card
`,
	`    P-->>S: Charged
    S-->>C: Order paid
\`\`\`

The server`,
	' answers only once the provider has.',
];

/** When each step of that answer is written, after the scenario starts. */
const SEQUENCE_STEP_MILLISECONDS = 3000;

/**
 * The turn under way, its answer written as far as `steps` of it, and ended at `endedAt` where that
 * is not null.
 */
function sequenceTurn(startedAt: number, steps: number, endedAt: number | null): ConversationTurn {
	return scenarioTurn(
		'turn-3',
		startedAt,
		'And how the payment provider is called?',
		[
			scenarioAnswer(
				'turn-3:answer',
				startedAt + 4000,
				SEQUENCE_ANSWER.slice(0, steps).join(''),
				endedAt === null,
			),
		],
		endedAt === null ? null : endedAt - startedAt,
	);
}

/**
 * A conversation whose answers hold Mermaid diagrams of several kinds, one whose code does not draw,
 * and one the Agent still writes, which shows as code until its block is closed.
 */
export const diagramScenarios: readonly PreviewScenario[] = [
	{
		area: 'conversation',
		id: 'conversation-diagrams',
		start: (stage) => {
			const startedAt = stage.now() - 6000;
			const earlier = stage.now() - 10 * 60_000;
			const conversation = scenarioConversation('conversation-diagrams', [
				scenarioTurn(
					'turn-1',
					earlier,
					'How does checkout go from the cart to a paid order? Draw it.',
					[scenarioAnswer('turn-1:answer', earlier + 20_000, FLOW_ANSWER)],
					24_000,
				),
				scenarioTurn(
					'turn-2',
					earlier + 2 * 60_000,
					'Show the classes and the branches too.',
					[scenarioAnswer('turn-2:answer', earlier + 2 * 60_000 + 15_000, MODEL_ANSWER)],
					18_000,
				),
				sequenceTurn(startedAt, 1, null),
			]);
			for (let steps = 2; steps <= SEQUENCE_ANSWER.length; steps += 1) {
				const ended = steps === SEQUENCE_ANSWER.length;
				stage.after((steps - 1) * SEQUENCE_STEP_MILLISECONDS, () =>
					stage.update((snapshot) => ({
						...snapshot,
						activity: ended ? scenarioActivity('idle', null) : snapshot.activity,
						conversation: {
							...snapshot.conversation,
							entries: [
								...snapshot.conversation.entries.slice(0, -1),
								sequenceTurn(startedAt, steps, ended ? stage.now() : null),
							],
						},
					})),
				);
			}
			return {
				actions: {
					...scenarioDraft(''),
					send: scenarioSend(stage, { kind: 'taken' }),
				},
				snapshot: scenarioSnapshot(conversation, scenarioActivity('working', startedAt), {
					autoAllow: 'off',
					capabilities: CAPABLE,
					controls: claudeControls(),
				}),
			};
		},
		title: agentConversationPreviewMessages.scenarioConversationDiagrams,
	},
];
