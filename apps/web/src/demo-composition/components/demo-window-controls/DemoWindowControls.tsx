import type { SettingsPlatform } from '@orchbee/workbench-client-protocol';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import styles from './DemoWindowControls.module.css';

export interface DemoWindowControlsProps {
	/**
	 * Hears how much of the window's top end the caption buttons take, which Desktop reads from the
	 * window's title-bar area: their width where they stand at the end, and 0 where the controls
	 * stand at the start.
	 */
	readonly onCaptionInlineSize: (inlineSize: number) => void;
	readonly system: SettingsPlatform;
}

/**
 * The controls the visitor's own system draws over the top band of the Desktop window, which
 * Desktop leaves to it, as a focused window shows them. On macOS the traffic lights at its start,
 * 12 px across and 20 px apart, the first centered 18 px in from the corner. On Windows the
 * minimize, maximize and close buttons Electron draws over its end, 45, 46 and 46 px wide, each
 * symbol a 10 px square drawn 1 px thin. On Linux the 32 px buttons Electron draws there, with
 * Chromium's 12 px window-control icons. They only draw: the window takes no pointer.
 */
export function DemoWindowControls({
	onCaptionInlineSize,
	system,
}: DemoWindowControlsProps): ReactNode {
	const caption = useRef<SVGSVGElement>(null);

	useLayoutEffect(() => {
		const element = caption.current;
		if (element === null) {
			onCaptionInlineSize(0);
			return undefined;
		}
		const observer = new ResizeObserver(([entry]) => {
			const inlineSize = entry?.borderBoxSize[0]?.inlineSize;
			if (inlineSize !== undefined) onCaptionInlineSize(inlineSize);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [onCaptionInlineSize, system]);

	if (system === 'macos') {
		return (
			<div aria-hidden='true' className={styles['controls']}>
				<svg className={styles['lights']} viewBox='0 0 70 36'>
					<circle className={styles['close']} cx='18' cy='18' r='5.75' strokeWidth='0.5' />
					<circle className={styles['minimize']} cx='38' cy='18' r='5.75' strokeWidth='0.5' />
					<circle className={styles['zoom']} cx='58' cy='18' r='5.75' strokeWidth='0.5' />
				</svg>
			</div>
		);
	}
	if (system === 'windows') {
		return (
			<div aria-hidden='true' className={styles['controls']}>
				<svg className={styles['caption']} ref={caption} viewBox='0 0 137 36'>
					<path className={styles['crisp']} d='M17 18.5H27' />
					<rect className={styles['crisp']} height='9' rx='1' width='9' x='63.5' y='13.5' />
					<path className={styles['stroke']} d='M109 13L119 23M119 13L109 23' strokeWidth='1.05' />
				</svg>
			</div>
		);
	}
	return (
		<div aria-hidden='true' className={styles['controls']}>
			<svg className={styles['caption']} ref={caption} viewBox='0 0 96 36'>
				<path className={styles['fill']} d='M11 21H21V23H11Z' />
				<path className={styles['fill']} d='M43 13H53V23H43ZM45 15V21H51V15Z' fillRule='evenodd' />
				<path
					className={styles['fill']}
					d='M80 16.59L76.46 13.05L75.05 14.46L78.59 18L75.05 21.54L76.46 22.95L80 19.41L83.54 22.95L84.95 21.54L81.41 18L84.95 14.46L83.54 13.05Z'
				/>
			</svg>
		</div>
	);
}
