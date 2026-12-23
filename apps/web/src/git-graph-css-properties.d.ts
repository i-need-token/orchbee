export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-git-graph-${string}`]: string | number | undefined;
	}
}
