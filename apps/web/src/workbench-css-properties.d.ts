export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-workbench-${string}`]: string | number | undefined;
		/** The Tab strip's setting a docked Area names: where its row's first Tab starts. */
		'--ob-comp-tab-strip-row-start-inset'?: string;
	}
}
