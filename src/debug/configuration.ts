/**
 * What the Debug command asks the manager's debugger for: the folder's ELF and hex, and where the
 * debug information's sources are, the user's in the folder and CODAL's under `codal:`.
 */
import type { SourcePrefixes } from 'microbit-clang-wasm-codal';

import { CODAL_SCHEME, DEBUG_TYPE, OUTPUTS } from '../config';

export function debugConfiguration({ project, codal }: SourcePrefixes) {
	return {
		type: DEBUG_TYPE,
		request: 'launch',
		name: 'Debug on the micro:bit',
		// The manager puts the folder's URI in for this, which on the web names no file otherwise.
		program: `\${workspaceFolder}/${OUTPUTS.elf}`,
		hex: `\${workspaceFolder}/${OUTPUTS.hex}`,
		// A `codal:` path is the debug information's own name, which the CODAL package reads by.
		sourceMap: { [project]: '${workspaceFolder}/', [codal]: `${CODAL_SCHEME}:${codal}` },
	};
}
