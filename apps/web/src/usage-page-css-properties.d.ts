export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-usage-${string}`]: string | number | undefined;
	}
}
