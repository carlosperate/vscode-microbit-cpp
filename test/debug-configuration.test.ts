import { expect, it } from 'vitest';

import { CODAL_SCHEME, DEBUG_TYPE, OUTPUTS } from '../src/config';
import { debugConfiguration } from '../src/debug/configuration';

const PREFIXES = { project: '/project/source/', codal: '/codal/libraries/' };

it('asks the manager\'s debugger for the folder\'s ELF and hex, flashing the hex first', () => {
	expect(debugConfiguration(PREFIXES)).toMatchObject({
		type: DEBUG_TYPE,
		request: 'launch',
		program: `\${workspaceFolder}/${OUTPUTS.elf}`,
		hex: `\${workspaceFolder}/${OUTPUTS.hex}`,
	});
});

it('maps the project\'s sources to the folder and CODAL\'s to codal:, under their own names', () => {
	expect(debugConfiguration(PREFIXES).sourceMap).toEqual({
		'/project/source/': '${workspaceFolder}/',
		'/codal/libraries/': `${CODAL_SCHEME}:/codal/libraries/`,
	});
});
