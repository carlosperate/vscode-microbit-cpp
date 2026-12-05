import { expect, it } from 'vitest';

import { CODAL_SCHEME, DEBUG_TYPE, OUTPUTS } from '../src/config';
import { launchConfiguration, withBuild } from '../src/debug/configuration';

const PREFIXES = { project: '/project/source/', codal: '/codal/libraries/' };
const ROOT = 'vscode-test-web://mount/project';

it('asks the manager\'s debugger for the folder\'s ELF and hex, flashing the hex first', () => {
	expect(launchConfiguration()).toMatchObject({
		type: DEBUG_TYPE,
		request: 'launch',
		program: `\${workspaceFolder}/${OUTPUTS.elf}`,
		hex: `\${workspaceFolder}/${OUTPUTS.hex}`,
	});
});

it('names the built hex as a whole URI, as nothing substitutes variables after it', () => {
	expect(withBuild({}, ROOT, PREFIXES).hex).toBe(`${ROOT}/${OUTPUTS.hex}`);
	expect(withBuild({}, `${ROOT}/`, PREFIXES).hex).toBe(`${ROOT}/${OUTPUTS.hex}`);
});

it('maps the project\'s sources to the folder and CODAL\'s to codal:, under their own names', () => {
	expect(withBuild({}, ROOT, PREFIXES).sourceMap).toEqual({
		'/project/source/': `${ROOT}/`,
		'/codal/libraries/': `${CODAL_SCHEME}:/codal/libraries/`,
	});
});

it('keeps the rest of a launch.json configuration, its own source map entries included', () => {
	const config = { type: DEBUG_TYPE, name: 'mine', sourceMap: { '/elsewhere/': 'file:///lib/' } };
	expect(withBuild(config, ROOT, PREFIXES)).toMatchObject({
		type: DEBUG_TYPE,
		name: 'mine',
		sourceMap: { '/elsewhere/': 'file:///lib/', '/project/source/': `${ROOT}/` },
	});
});

it('lets a configuration map CODAL to a checkout of its own, ahead of the defaults', () => {
	const sourceMap = { '/codal/libraries/codal-core/': 'file:///core/', '/codal/libraries/': 'file:///codal/' };
	const mapped = withBuild({ sourceMap }, ROOT, PREFIXES).sourceMap;
	expect(mapped).toEqual({ ...sourceMap, '/project/source/': `${ROOT}/` });
	expect(Object.keys(mapped)).toEqual(['/codal/libraries/codal-core/', '/codal/libraries/', '/project/source/']);
});
