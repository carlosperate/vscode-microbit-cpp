import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';

/** Line endings on a Windows checkout can turn them into CRLF. */
const lines = (text: string) => text.split(/\r?\n/);

// Read from disk: vitest cannot import src/project/template.ts, which imports the .cpp as text.
const codalJson = () => readFile(path.join(__dirname, '..', 'template', 'codal.json'), 'utf8');

/** Create Project writes it back from the parsed JSON, so that has to give the file as it is. */
it("the template's codal.json is written back unchanged", async () => {
	const text = await codalJson();
	expect(lines(`${JSON.stringify(JSON.parse(text), null, 4)}\n`)).toEqual(lines(text));
});

/** Any other settings would have the first build of a new project compile CODAL. */
it('the default codal.json is the CODAL and the settings the recipe package ships prebuilt', async () => {
	const recipe = JSON.parse(
		await readFile(path.join(__dirname, '..', 'node_modules', 'microbit-clang-wasm-codal', 'package.json'), 'utf8')
	);
	const written = JSON.parse(await codalJson());
	expect(written.target).toEqual(recipe.codal.codalJson.target);
	expect(written.config).toEqual({ MICROBIT_BLE_ENABLED: 0, MICROBIT_BLE_PAIRING_MODE: 0 });
});
