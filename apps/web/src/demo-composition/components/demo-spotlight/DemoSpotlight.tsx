import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoSpotlight.module.css';

export interface DemoSpotlightProps {
	readonly tour: DemoTour;
}

/** How often the bright part follows what it shows, as the window lays itself out. */
const FOLLOW_MILLISECONDS = 250;
/** A part of the target narrower or shorter than this, in pixels, leaves the whole window dim. */
const SMALLEST_PART = 8;

/**
 * Dims the rest of the window it lies over a little around what the step is about, which stays
 * bright: no box and no bubble mark it. A window that shows none of it, or where it lies in the
 * other window, dims whole, and once it has gone, as a closed diff has, neither window dims.
 */
export function DemoSpotlight({ tour }: DemoSpotlightProps): ReactNode {
	const spot = useSyncExternalStore(tour.subscribe, tour.spotlight);
	const layerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const layer = layerRef.current;
		const frame = layer?.parentElement ?? null;
		if (layer === null || frame === null) return undefined;
		if (spot === null) {
			delete layer.dataset['lit'];
			return undefined;
		}
		const place = (): void => {
			const target = tour.spotRect(spot.target, frame);
			if (target === null) {
				delete layer.dataset['lit'];
				return;
			}
			if (target === 'elsewhere') {
				layer.dataset['lit'] = 'whole';
				return;
			}
			// The window's panel cuts it off: the bright part lights only what shows of the target.
			const own = frame.getBoundingClientRect();
			const shown = frame.closest('[data-demo-shown]')?.getBoundingClientRect() ?? own;
			const bounds = {
				bottom: Math.min(own.bottom, shown.bottom),
				left: Math.max(own.left, shown.left),
				right: Math.min(own.right, shown.right),
				top: Math.max(own.top, shown.top),
			};
			if (
				Math.min(target.right, bounds.right) - Math.max(target.left, bounds.left) < SMALLEST_PART ||
				Math.min(target.bottom, bounds.bottom) - Math.max(target.top, bounds.top) < SMALLEST_PART
			) {
				layer.dataset['lit'] = 'whole';
				return;
			}
			const left = Math.max(target.left, bounds.left);
			const top = Math.max(target.top, bounds.top);
			const width = Math.min(target.right, bounds.right) - left;
			const height = Math.min(target.bottom, bounds.bottom) - top;
			const { style } = layer;
			style.setProperty(
				'--ob-comp-demo-spotlight-inline-start',
				`${(left - own.left).toFixed(1)}px`,
			);
			style.setProperty('--ob-comp-demo-spotlight-block-start', `${(top - own.top).toFixed(1)}px`);
			style.setProperty('--ob-comp-demo-spotlight-inline-size', `${width.toFixed(1)}px`);
			style.setProperty('--ob-comp-demo-spotlight-block-size', `${height.toFixed(1)}px`);
			if (layer.dataset['lit'] === 'hole') return;
			// Lit afresh, the bright part appears where it stands rather than gliding there.
			layer.getBoundingClientRect();
			layer.dataset['lit'] = 'hole';
		};
		place();
		const timer = window.setInterval(place, FOLLOW_MILLISECONDS);
		return () => {
			window.clearInterval(timer);
		};
	}, [spot, tour]);

	return (
		<div aria-hidden='true' className={styles['layer']} ref={layerRef}>
			<div className={styles['whole']} />
			<div className={styles['hole']} />
		</div>
	);
}
