/**
 * The manager's debug configuration for the folder's program, and what a debug build adds to it:
 * the hex to flash, and where the debug information's sources are, CODAL's under `codal:`.
 */
import type { SourcePrefixes } from 'microbit-clang-wasm-codal';

import { CODAL_SCHEME, DEBUG_TYPE, OUTPUTS } from '../config';

/** What the Debug command starts, as a launch.json would say it; the build is the resolver's. */
export function launchConfiguration() {
	return {
		type: DEBUG_TYPE,
		request: 'launch',
		name: 'Debug on the micro:bit',
		// The manager puts the folder's URI in for this, which on the web names no file otherwise.
		program: `\${workspaceFolder}/${OUTPUTS.elf}`,
		hex: `\${workspaceFolder}/${OUTPUTS.hex}`,
	};
}

/**
 * Whole URIs from the folder's `root`, as nothing substitutes variables after this runs. The
 * configuration's own source map entries win and stay first, as the manager takes the first match.
 */
export function withBuild<T extends object>(config: T, root: string, { project, codal }: SourcePrefixes): T & { hex: string; sourceMap: object } {
	const folder = root.replace(/\/$/, '');
	const given: unknown = (config as { sourceMap?: unknown }).sourceMap;
	const sourceMap = (typeof given === 'object' && given !== null ? given : {}) as Record<string, unknown>;
	return {
		...config,
		hex: `${folder}/${OUTPUTS.hex}`,
		sourceMap: { ...sourceMap, [project]: sourceMap[project] ?? `${folder}/`, [codal]: sourceMap[codal] ?? `${CODAL_SCHEME}:${codal}` },
	};
}
