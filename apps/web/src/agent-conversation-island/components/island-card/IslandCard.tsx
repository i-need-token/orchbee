import { Button } from '@orchbee/ui/components';
import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';

import type {
	ConversationIsland,
	IslandCardHandle,
} from '../../agent-conversation-island-contract';
import styles from './IslandCard.module.css';

interface IslandCardProps {
	readonly ref?: Ref<IslandCardHandle> | undefined;
	/** What the terminal leaves out of what it shows, above it. */
	readonly children?: ReactNode | undefined;
	readonly island: ConversationIsland;
}

/** How long a card that came by itself takes no click or key: the gap of a double click. */
const SETTLING_MS = 500;

/**
 * The Agent's terminal in a card at the top of the dock, in the place a request waits in. It never
 * takes the keys by itself: a press on it, or the key that goes to the card, does. What the person
 * opened, to type in or to pick from, takes them at once; a card that came by itself takes no click
 * or key for its first half second, so a press meant for something else never lands in the terminal.
 * Its keys are the terminal's own, the view's shortcuts leaving them alone, and Escape goes to the
 * Agent.
 */
export function IslandCard({ children, island, ref }: IslandCardProps): ReactNode {
	const { kind } = island;
	const opened = kind !== 'waiting';
	const [inputRequest, setInputRequest] = useState(opened ? 1 : 0);
	const [waited, setWaited] = useState(false);
	const settled = opened || waited;
	const [shownKind, setShownKind] = useState(kind);
	if (shownKind !== kind) {
		setShownKind(kind);
		if (kind === 'picking') setInputRequest(inputRequest + 1);
	}
	useEffect(() => {
		if (opened) return undefined;
		const timer = setTimeout(() => setWaited(true), SETTLING_MS);
		return () => clearTimeout(timer);
	}, [opened]);
	useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				if (!settled) return false;
				setInputRequest((request) => request + 1);
				return true;
			},
		}),
		[settled],
	);
	return (
		<section
			aria-label={island.title}
			className={styles['card']}
			data-island-card=''
			data-kind={kind}
		>
			<div className={styles['head']}>
				<h3 className={styles['title']}>{island.title}</h3>
				{island.onCollapse === null ? null : (
					<Button size='xs' type='button' variant='ghost' onClick={island.onCollapse}>
						{island.collapseLabel}
					</Button>
				)}
			</div>
			{children}
			<div className={styles['screen']} data-conversation-owns-keys='' inert={!settled}>
				{island.screen(inputRequest)}
			</div>
		</section>
	);
}
