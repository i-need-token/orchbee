import { Button, ProductIcon } from '@orchbee/ui/components';
import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';

import type {
	ConversationIsland,
	IslandCardHandle,
} from '../../agent-conversation-island-contract';
import styles from './IslandCard.module.css';

interface IslandCardProps {
	readonly ref?: Ref<IslandCardHandle> | undefined;
	/** What the Agent leaves out of what it shows, above it. */
	readonly children?: ReactNode | undefined;
	readonly island: ConversationIsland;
}

/** How long a place that came by itself takes no click or key: the gap of a double click. */
const SETTLING_MS = 500;

/**
 * The conversation's own place for what the Agent draws itself, at the top of the dock where a
 * request waits, in the look of a command's output: where it comes from above, and what the Agent
 * shows under it. It never takes the keys by itself: a press on it, or the key that goes to it, does.
 * What the person opened, to type in or to pick from, takes them at once; a place that came by itself
 * takes no click or key for its first half second, so a press meant for something else never lands
 * in it. Its keys are the Agent's, the view's shortcuts leaving them alone, and Escape goes to the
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
			className={styles['root']}
			data-island-card=''
			data-kind={kind}
		>
			<div className={styles['card']}>
				<div className={styles['head']}>
					<ProductIcon name={kind === 'waiting' ? 'warning' : 'output'} />
					<h3 className={styles['title']}>{island.title}</h3>
					{island.hint === null ? null : <span className={styles['hint']}>{island.hint}</span>}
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
			</div>
		</section>
	);
}
