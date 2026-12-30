export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-limit-${string}`]: string | undefined;
		[propertyName: `--ob-comp-usage-${string}`]: string | number | undefined;
	}
}
