import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	type ResizablePanelGroupHandle,
} from '@orchbee/ui/components';
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react';

import styles from './GitGraphSplit.module.css';

/** A pane that keeps its size in pixels, whatever room there is beside it. */
interface GraphSidePane {
	readonly content: ReactNode;
	/** Whether it keeps its size whatever a person does. */
	readonly fixed?: boolean | undefined;
	readonly id: string;
	/** Whether it shares the surface of what it stands beside, as wide as whose tiles its edge then is. */
	readonly inset?: boolean | undefined;
	/** The least size it can be used at. */
	readonly least: number;
	/** The largest share it takes of the room, from 0 to 1; all of it where nothing is said. */
	readonly most?: number | undefined;
	/** Gives it back the size it has until it is dragged, which a double click on its edge asks for. */
	readonly onReset: () => void;
	readonly onSized: (size: number) => void;
	/** The size it was left at, or the one it has until then. */
	readonly size: number;
}

interface GitGraphSplitProps {
	readonly after: GraphSidePane | null;
	readonly before: GraphSidePane | null;
	/** What takes the room the panes leave. */
	readonly children: ReactNode;
	readonly id: string;
	/** The least size of what stands between the panes. */
	readonly least: number;
	readonly orientation: 'horizontal' | 'vertical';
}

type LayoutChanged = NonNullable<ComponentProps<typeof ResizablePanelGroup>['onLayoutChanged']>;

/** How far a share of the room, in percent, moves before its pane counts as sized anew. */
const TOLERANCE = 0.2;

/** The pixels a pane asks for where there are this many to share. */
function wantedIn(room: number, { most = 1, size }: GraphSidePane): number {
	return Math.min(size, most * room);
}

/** Something with a pane at one or both of its sides, each as large as it was last dragged. */
export function GitGraphSplit({
	after,
	before,
	children,
	id,
	least,
	orientation,
}: GitGraphSplitProps): ReactNode {
	const element = useRef<HTMLDivElement>(null);
	const group = useRef<ResizablePanelGroupHandle>(null);
	const panes = [before, after].filter((pane) => pane !== null);
	/** The pixels there are to share, without the edges between the parts. */
	const roomOf = (): number => {
		const { clientHeight = 0, clientWidth = 0 } = element.current ?? {};
		return (orientation === 'horizontal' ? clientWidth : clientHeight) - panes.length;
	};
	/** The share of the room each part gets, in percent; the panes give way where it is short. */
	const sharesIn = (room: number): Record<string, number> => {
		const wanted = panes.reduce((sum, pane) => sum + wantedIn(room, pane), 0);
		const given = Math.min(1, Math.max(0, room - least) / Math.max(1, wanted));
		const shareOf = (pane: GraphSidePane | null): number =>
			pane === null ? 0 : ((wantedIn(room, pane) * given) / room) * 100;
		// The group takes the shares in the order its parts stand in.
		return {
			...(before === null ? {} : { [before.id]: shareOf(before) }),
			[id]: 100 - shareOf(before) - shareOf(after),
			...(after === null ? {} : { [after.id]: shareOf(after) }),
		};
	};
	const fit = useMemoizedFn(() => {
		const room = roomOf();
		if (group.current === null || room <= 0) return;
		const shares = sharesIn(room);
		// A pane that just came or went is not known to the group yet, which tells once it is.
		const known = Object.keys(group.current.getLayout()).join('\n');
		if (known === Object.keys(shares).join('\n')) group.current.setLayout(shares);
	});
	const onLayoutChanged: LayoutChanged = useMemoizedFn((layout, { isUserInteraction }) => {
		if (!isUserInteraction) {
			fit();
			return;
		}
		const room = roomOf();
		if (room <= 0) return;
		const fitting = sharesIn(room);
		for (const pane of panes) {
			const share = layout[pane.id];
			if (share === undefined) continue;
			if (Math.abs(share - (fitting[pane.id] ?? 0)) < TOLERANCE) continue;
			pane.onSized(Math.round((share / 100) * room));
		}
	});
	const [beforeSize, afterSize] = [before?.size, after?.size];
	const [beforeMost, afterMost] = [before?.most, after?.most];
	useLayoutEffect(fit, [afterMost, afterSize, beforeMost, beforeSize, fit, orientation]);
	useLayoutEffect(() => {
		// Where its parts change along with its size, the group keeps their shares and tells nobody.
		if (element.current === null) return undefined;
		const observer = new ResizeObserver(fit);
		observer.observe(element.current);
		return () => observer.disconnect();
	}, [fit]);

	const panelOf = ({ content, id: pane, least: minimum }: GraphSidePane): ReactNode => (
		<ResizablePanel
			className={styles['pane']}
			groupResizeBehavior='preserve-pixel-size'
			id={pane}
			minSize={minimum}
		>
			{content}
		</ResizablePanel>
	);
	const edgeOf = ({ fixed = false, inset = false, onReset }: GraphSidePane): ReactNode => (
		<ResizableHandle
			className={styles['edge']}
			data-inset={inset ? '' : undefined}
			disabled={fixed}
			onDoubleClick={fixed ? undefined : onReset}
		/>
	);
	return (
		<ResizablePanelGroup
			elementRef={element}
			groupRef={group}
			orientation={orientation}
			onLayoutChanged={onLayoutChanged}
		>
			{before === null ? null : (
				<>
					{panelOf(before)}
					{edgeOf(before)}
				</>
			)}
			<ResizablePanel className={styles['pane']} id={id} minSize={least}>
				{children}
			</ResizablePanel>
			{after === null ? null : (
				<>
					{edgeOf(after)}
					{panelOf(after)}
				</>
			)}
		</ResizablePanelGroup>
	);
}
