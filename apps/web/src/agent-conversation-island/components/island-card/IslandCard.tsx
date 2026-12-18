import { Button, ProductIcon } from '@orchbee/ui/components';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';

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

/** How a way of the heading looks: the first of a heading alone leads, and none beside a screen. */
function wayVariant(index: number, screenShown: boolean): 'default' | 'ghost' | 'outline' {
	if (screenShown) return 'ghost';
	return index === 0 ? 'default' : 'outline';
}

/**
 * The conversation's own place for what the Agent draws itself, at the top of the dock where a
 * request waits, in the look of a command's output: where it comes from above, with the ways its
 * heading offers, and what the Agent shows under it once the person asks for it, which takes the keys
 * at once. A heading that came by itself takes no click or key for its first half second, so a press
 * meant for something else never lands on its ways. Its keys are the Agent's, the view's shortcuts
 * leaving them alone, and Escape goes to the Agent.
 */
export function IslandCard({ children, island, ref }: IslandCardProps): ReactNode {
	const { kind, screen, ways } = island;
	const screenShown = screen !== null;
	const [inputRequest, setInputRequest] = useState(screenShown ? 1 : 0);
	const [waited, setWaited] = useState(false);
	const settled = screenShown || waited;
	const [shownKind, setShownKind] = useState(kind);
	const [shownScreen, setShownScreen] = useState(screenShown);
	if (shownKind !== kind || shownScreen !== screenShown) {
		setShownKind(kind);
		setShownScreen(screenShown);
		if ((shownKind !== kind && kind === 'picking') || (screenShown && !shownScreen)) {
			setInputRequest(inputRequest + 1);
		}
	}
	useEffect(() => {
		if (screenShown) return undefined;
		const timer = setTimeout(() => setWaited(true), SETTLING_MS);
		return () => clearTimeout(timer);
	}, [screenShown]);
	const waysElement = useRef<HTMLDivElement>(null);
	useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				if (!settled) return false;
				if (screen !== null) {
					setInputRequest((request) => request + 1);
					return true;
				}
				const first = waysElement.current?.querySelector('button') ?? null;
				first?.focus();
				return first !== null;
			},
		}),
		[screen, settled],
	);
	return (
		<section
			aria-label={island.title}
			className={styles['root']}
			data-heading-only={screenShown ? undefined : ''}
			data-island-card=''
			data-kind={kind}
		>
			<div className={styles['card']}>
				<div className={styles['head']}>
					<div className={styles['label']}>
						<ProductIcon name={kind === 'waiting' ? 'warning' : 'output'} />
						<h3 className={styles['title']}>{island.title}</h3>
					</div>
					{ways.length === 0 ? null : (
						<div className={styles['ways']} inert={!settled} ref={waysElement}>
							{ways.map((way, index) => (
								<Button
									key={way.label}
									disabled={way.busy === true}
									size='xs'
									type='button'
									variant={wayVariant(index, screen !== null)}
									onClick={way.run}
								>
									{way.label}
								</Button>
							))}
						</div>
					)}
					{island.onCollapse === null ? null : (
						<Button size='xs' type='button' variant='ghost' onClick={island.onCollapse}>
							{island.collapseLabel}
						</Button>
					)}
				</div>
				{children}
				{screen === null ? null : (
					<div className={styles['screen']} data-conversation-owns-keys=''>
						{screen(inputRequest)}
					</div>
				)}
			</div>
		</section>
	);
}
