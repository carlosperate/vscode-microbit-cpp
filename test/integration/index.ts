/**
 * The integration tests: one bundle run on two hosts, `@vscode/test-web` in a
 * browser and `@vscode/test-electron` on the desktop. They cover what a stubbed
 * `vscode` cannot: that the shipped compiler loads through `workspace.fs`, that
 * a real build lands a hex in a real workspace, and that the two hosts' worker
 * routes both work.
 *
 * Every check reports before it asserts, so a failing run says which assumption
 * broke rather than stopping at the first one.
 */
import type { Optimisation } from 'microbit-clang-wasm-codal';
import * as vscode from 'vscode';

import type { BoardInfo, HexSource, MicrobitManagerApi } from 'vscode-bbcmicrobit-manager-api';

import type { ExtensionApi } from '../../src/activate';
import type { BuildResult } from '../../src/build/build';
import { saveDebugLevel } from '../../src/build/debug';
import { flash } from '../../src/build/flash';
import {
	CODAL_SCHEME,
	COMMANDS,
	CONTAINER_ID,
	DEBUG_TYPE,
	EXTENSION_ID,
	MANAGER_API_VERSION,
	MANAGER_EXTENSION,
	OUTPUTS,
	PRODUCT,
	VIEW_ID,
} from '../../src/config';
import { launchConfiguration } from '../../src/debug/configuration';
import { checkManager } from '../../src/manager/api';
import { CODAL_JSON, FILES, TEMPLATE } from '../../src/project/template';
import manifest from '../../package.json';

const failures: string[] = [];

function record(name: string, ok: boolean, detail: string): void {
	if (!ok) failures.push(name);
	console.log(`[test] ${ok ? 'PASS' : 'FAIL'}  ${name}\n[test]       ${detail}`);
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function exists(uri: vscode.Uri): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}

const remove = (uri: vscode.Uri) => vscode.workspace.fs.delete(uri, { recursive: true }).then(undefined, () => undefined);

export async function run(): Promise<void> {
	const extension = vscode.extensions.getExtension<ExtensionApi>(EXTENSION_ID);
	if (!extension) {
		throw new Error(
			`${EXTENSION_ID} is not loaded. --extensionTestsPath must point inside ` +
				'--extensionDevelopmentPath, or the script runs in a host this extension does not exist in.'
		);
	}
	const root = vscode.workspace.workspaceFolders?.[0]?.uri;
	if (!root) throw new Error('no workspace folder: the bench has to be open');

	const api = await extension.activate();
	await resetBench(root);
	checkTheHostLoadedItsOwnEntry(api);
	await checkContributedCommandsResolve();
	await checkTheSidebarIsItsOwn();
	await checkTheManagerIsLinked(api);
	await checkABuildWritesTheHex(root, api);
	await checkADebugBuildFollowsItsLevel(root, api);
	await checkDebugStartsTheManagersDebugger(api);
	await checkF5BuildsAsDebugDoes(root, api);
	await checkAnErrorIsReportedByFileAndLine(root, api);
	await checkUnsavedEditsAreBuilt(root, api);
	await checkTheNewestBuildWins(root, api);
	await checkCompletionsComeFromTheCompiler(root);
	await checkCodalJsonSettingsTakeEffect(root, api);
	await checkAFlashHandsTheManagerWhatItBuilt(api);
	await checkAV1IsRefusedRatherThanFlashed(api);
	await checkCreateProject(root);

	summarise();
}

/** A browser bundle loaded by the node host, or the other way round, is a manifest mistake nothing else catches. */
function checkTheHostLoadedItsOwnEntry(api: ExtensionApi): void {
	const isNode = typeof process === 'object' && typeof process.versions?.node === 'string';
	const expected = isNode ? 'node' : 'browser';
	record('the host loaded its own entry point', api.entry === expected, `entry ${api.entry}, host is ${expected}`);
}

async function checkContributedCommandsResolve(): Promise<void> {
	const registered = new Set(await vscode.commands.getCommands(true));
	const missing = Object.values(COMMANDS).filter((id) => !registered.has(id));
	record('every contributed command is registered', missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : Object.values(COMMANDS).join(', '));
}

/**
 * A container id that does not resolve sends the view to the Explorer with
 * nothing but a log line. The workbench registers a `.focus` command per view
 * and container only once it has accepted them, so this asks it, not the JSON.
 */
async function checkTheSidebarIsItsOwn(): Promise<void> {
	const container = manifest.contributes.viewsContainers.activitybar.find((entry) => entry.id === CONTAINER_ID);
	const registered = await vscode.commands.getCommands(true);
	const expected = [`workbench.view.extension.${CONTAINER_ID}`, `${VIEW_ID}.focus`];
	const missing = expected.filter((command) => !registered.includes(command));
	record(
		'the workbench registered our own container and its view',
		container?.title === PRODUCT && missing.length === 0,
		`${CONTAINER_ID} "${String(container?.title)}"${missing.length ? `, missing: ${missing.join(', ')}` : `, ${expected.join(', ')}`}`
	);
}

/**
 * The seam the split creates, and the only place it can be seen: the manager is
 * another extension, so the buttons in the panel are strings in a manifest until
 * a real one is loaded beside this, serving the API it was built against.
 */
async function checkTheManagerIsLinked(api: ExtensionApi): Promise<void> {
	const manager = vscode.extensions.getExtension(MANAGER_EXTENSION);
	if (!manager) {
		record(
			'the manager extension is loaded beside this one',
			false,
			`${MANAGER_EXTENSION} is not loaded. The harness unpacks it into .vscode-test/manager and passes that folder to both hosts.`
		);
		return;
	}

	let exported: unknown;
	try {
		exported = await manager.activate();
	} catch (error) {
		record('the manager extension activates', false, `activate() threw: ${String(error)}`);
		return;
	}
	const check = checkManager(exported, MANAGER_API_VERSION);
	record(
		'the manager serves the API this extension was built against',
		check.kind === 'accepted',
		`${check.kind}, this needs ${MANAGER_API_VERSION}${check.kind === 'accepted' ? '' : `, problem: ${String(api.manager.problem)}`}`
	);
	if (check.kind !== 'accepted') return;

	record(
		'the manager took the menu group',
		api.manager.registered,
		`registered=${String(api.manager.registered)}, API ${check.api.version}`
	);
	checkTheButtonsRunRealCommands(check.api);
}

/**
 * Welcome content is markdown, so the manager's command id is spelled out in our
 * manifest and nothing but this compares it with the id the API publishes. A
 * wrong one is a button that does nothing at all.
 */
function checkTheButtonsRunRealCommands(manager: MicrobitManagerApi): void {
	const welcome = manifest.contributes.viewsWelcome.filter((entry) => entry.view === VIEW_ID);
	const linked = welcome.flatMap((entry) => [...entry.contents.matchAll(/\(command:([^)]+)\)/g)].map((match) => match[1]));
	const ours = new Set<string>(Object.values(COMMANDS));
	const theirs = new Set<string>(Object.values(manager.commands));
	const unknown = linked.filter((command) => !ours.has(command) && !theirs.has(command));
	record(
		'every button in the panel runs a command one of the two extensions publishes',
		linked.length > 0 && unknown.length === 0,
		unknown.length ? `unknown: ${unknown.join(', ')}` : linked.join(', ')
	);
}

/**
 * An interrupted earlier run can leave a second `main()` in `new-project/`, which fails the link on
 * duplicate symbols, or a broken `main.cpp`, which would fail every build after it. Restoring rather
 * than only deleting is what makes the bench self-healing.
 */
async function resetBench(root: vscode.Uri): Promise<void> {
	await Promise.all(
		[...Object.values(OUTPUTS), 'bad.cpp', 'new-project'].map((name) => remove(vscode.Uri.joinPath(root, name)))
	);
	await write(root, FILES.codalJson, CODAL_JSON);
	await write(root, FILES.main, TEMPLATE);
}

async function write(folder: vscode.Uri, file: string, text: string): Promise<void> {
	const uri = vscode.Uri.joinPath(folder, file);
	await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
	await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(text));
}

const readBytes = async (folder: vscode.Uri, file: string) => {
	const uri = vscode.Uri.joinPath(folder, file);
	return (await exists(uri)) ? vscode.workspace.fs.readFile(uri) : undefined;
};

const read = async (folder: vscode.Uri, file: string) => {
	const bytes = await readBytes(folder, file);
	return bytes && decode(bytes);
};

async function checkABuildWritesTheHex(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const hex = vscode.Uri.joinPath(root, OUTPUTS.hex);
	const map = vscode.Uri.joinPath(root, OUTPUTS.map);

	const started = Date.now();
	await vscode.commands.executeCommand(COMMANDS.build);
	const elapsed = Date.now() - started;

	const last = api.builds.last();
	if (!last?.ok) {
		record('a build writes MICROBIT.hex', false, `the build did not succeed: ${last?.error ?? last?.output ?? 'no record'}`);
		return;
	}
	const written = await exists(hex) ? decode(await vscode.workspace.fs.readFile(hex)) : '';
	const looksLikeHex = written.startsWith(':') && /:00000001FF\s*$/.test(written) && written.length > 100_000;
	record('a build writes MICROBIT.hex', looksLikeHex, `${written.length} characters in ${elapsed} ms, first build in this host`);
	record('the build writes the link map beside it', await exists(map), map.path);
	const elf = await readBytes(root, OUTPUTS.elf);
	record('the build writes MICROBIT.elf beside it', isElf(elf), `${elf?.byteLength ?? 0} bytes, compiled at ${String(last.optimisation)}`);
}

const isElf = (bytes: Uint8Array | undefined) => bytes !== undefined && decode(bytes.subarray(0, 4)) === '\x7fELF';

/** The setting is per folder, so the gate saves it as the command does and leaves the bench without it. */
async function checkADebugBuildFollowsItsLevel(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const folder = vscode.workspace.getWorkspaceFolder(root)!;
	const setLevel = (level: Optimisation | undefined) => saveDebugLevel(folder, level);
	const optimised = await read(root, OUTPUTS.hex);
	try {
		await setLevel(undefined);
		await vscode.commands.executeCommand(COMMANDS.debugBuild);
		const debug = api.builds.last();
		const hex = await read(root, OUTPUTS.hex);
		record(
			'a debug build compiles the user\'s files at -O0 by default, into a different hex',
			debug?.ok === true && debug.optimisation === '-O0' && hex !== undefined && optimised !== undefined && hex !== optimised,
			`ok=${String(debug?.ok)} at ${String(debug?.optimisation)}, hex ${hex === optimised ? 'unchanged' : 'changed'} ${debug?.error ?? ''}`
		);
		record('a debug build writes MICROBIT.elf too', isElf(await readBytes(root, OUTPUTS.elf)), OUTPUTS.elf);

		await setLevel('-O1');
		await vscode.commands.executeCommand(COMMANDS.debugBuild);
		const chosen = api.builds.last();
		record('a debug build follows the folder\'s level', chosen?.ok === true && chosen.optimisation === '-O1', `ok=${String(chosen?.ok)} at ${String(chosen?.optimisation)}`);

		// Flash builds through the same path as Build, without the debug flag.
		await vscode.commands.executeCommand(COMMANDS.build);
		const plain = api.builds.last();
		const same = (await read(root, OUTPUTS.hex)) === optimised;
		record(
			'Build stays at -O2 while the folder has a debug level, giving the same hex as before',
			plain?.ok === true && plain.optimisation === '-O2' && same,
			`ok=${String(plain?.ok)} at ${String(plain?.optimisation)}, hex ${same ? 'the same' : 'different'}`
		);
	} finally {
		await setLevel(undefined);
	}
}

/**
 * What reaches the manager's launch, which this stops, as it would otherwise end at a board. A `*`
 * provider runs after every one for the type, so it sees what the build added.
 */
async function launched(start: () => Thenable<unknown>): Promise<vscode.DebugConfiguration | undefined> {
	let asked: vscode.DebugConfiguration | undefined;
	const recorder = vscode.debug.registerDebugConfigurationProvider('*', {
		resolveDebugConfigurationWithSubstitutedVariables: (_folder, configuration) => {
			asked = configuration;
			return undefined;
		},
	});
	try {
		await start();
	} finally {
		recorder.dispose();
	}
	return asked;
}

/** The folder's ELF and built hex as whole URIs, with the project's sources and CODAL's mapped. */
function asksForTheBuild(asked: vscode.DebugConfiguration | undefined): boolean {
	const sourceMap = (asked?.sourceMap ?? {}) as Record<string, string>;
	return (
		asked?.type === DEBUG_TYPE &&
		asked.request === 'launch' &&
		String(asked.program).endsWith(`/${OUTPUTS.elf}`) &&
		String(asked.hex).endsWith(`/${OUTPUTS.hex}`) &&
		!JSON.stringify(asked).includes('${') &&
		Object.keys(sourceMap).join() === '/project/source/,/codal/libraries/' &&
		sourceMap['/project/source/'].endsWith('/') &&
		sourceMap['/codal/libraries/'] === `${CODAL_SCHEME}:/codal/libraries/`
	);
}

/** Debug builds at the folder's level and asks the manager's debugger for the result. */
async function checkDebugStartsTheManagersDebugger(api: ExtensionApi): Promise<void> {
	const asked = await launched(() => vscode.commands.executeCommand(COMMANDS.debug));
	const built = api.builds.last();
	record(
		'Debug builds at the debug level and starts the manager\'s debugger on its ELF and hex, CODAL\'s sources under codal:',
		built?.ok === true && built.optimisation === '-O0' && asksForTheBuild(asked),
		`built ok=${String(built?.ok)} at ${String(built?.optimisation)}; asked ${JSON.stringify(asked)}`
	);

	const opens = 'a codal: file opens with CODAL\'s source, as C++';
	try {
		const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(`${CODAL_SCHEME}:/codal/libraries/codal-microbit-v2/model/MicroBit.cpp`));
		record(opens, document.getText().includes('MicroBit::init') && document.languageId === 'cpp', `${document.lineCount} lines, ${document.languageId}`);
	} catch (error) {
		record(opens, false, String(error));
	}
}

/**
 * F5 with no launch.json, as on a project never built: VS Code picks the manager's debugger for the
 * open C++ file, the manager fills its default without a hex, and the build here supplies one.
 */
async function checkF5BuildsAsDebugDoes(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const folder = vscode.workspace.getWorkspaceFolder(root)!;
	const outputs = Object.values(OUTPUTS).map((name) => vscode.Uri.joinPath(root, name));
	await Promise.all(outputs.map(remove));
	await vscode.window.showTextDocument(vscode.Uri.joinPath(root, FILES.main));
	const start = (config: object | string) => () => vscode.debug.startDebugging(folder, config as vscode.DebugConfiguration);

	let before = api.builds.last();
	const asked = await launched(start({}));
	const built = api.builds.last();
	record(
		'F5 with no launch.json makes a debug build and flashes it, as Debug does',
		built !== before && built?.ok === true && built.optimisation === '-O0' && asksForTheBuild(asked),
		`built ${built === before ? 'nothing' : `ok=${String(built?.ok)} at ${String(built?.optimisation)}`}; asked ${JSON.stringify(asked)}`
	);

	// With its source moved aside, the folder holds an ELF and hex as if built elsewhere.
	before = api.builds.last();
	const main = vscode.Uri.joinPath(root, FILES.main);
	const aside = vscode.Uri.joinPath(root, `${FILES.main}.aside`);
	await vscode.workspace.fs.rename(main, aside);
	try {
		const prebuilt = await launched(start({ ...launchConfiguration(), name: 'prebuilt' }));
		const kept = (await Promise.all(outputs.map(exists))).every(Boolean);
		record(
			'a session in a folder with no C++ sources flashes its ELF and hex as they are, and keeps them',
			api.builds.last() === before && kept && String(prebuilt?.hex).endsWith(`/${OUTPUTS.hex}`) && prebuilt?.sourceMap === undefined,
			`${api.builds.last() === before ? 'no build' : 'built'}, outputs ${kept ? 'kept' : 'gone'}; asked ${JSON.stringify(prebuilt)}`
		);
	} finally {
		await vscode.workspace.fs.rename(aside, main, { overwrite: true });
	}

	// Never built, so only the build could give the board a program, which this configuration says not to.
	await Promise.all(outputs.map(remove));
	before = api.builds.last();
	const elf = { type: DEBUG_TYPE, request: 'launch', name: 'by hand', program: `\${workspaceFolder}/${OUTPUTS.elf}` };
	const launch = vscode.workspace.getConfiguration('launch', root);
	await launch.update('configurations', [elf], vscode.ConfigurationTarget.WorkspaceFolder);
	try {
		const asIs = await launched(start(elf.name));
		const other = await launched(start({ ...elf, program: '${workspaceFolder}/other.elf', hex: `\${workspaceFolder}/${OUTPUTS.hex}` }));
		record(
			'a launch.json configuration with no hex debugs the board as it is, unbuilt; another ELF starts with no build',
			api.builds.last() === before && asIs?.name === elf.name && asIs.hex === undefined && String(other?.program).endsWith('/other.elf'),
			`${api.builds.last() === before ? 'no build' : 'built'}; asked ${JSON.stringify(asIs)} and ${JSON.stringify(other)}`
		);
	} finally {
		await launch.update('configurations', undefined, vscode.ConfigurationTarget.WorkspaceFolder);
	}

	await write(root, 'bad.cpp', 'int main() { nope; }\n');
	try {
		const failed = await launched(start({}));
		record('a failed build starts no session', api.builds.last()?.ok === false && failed === undefined, `asked ${JSON.stringify(failed)}`);
	} finally {
		await remove(vscode.Uri.joinPath(root, 'bad.cpp'));
	}
}

async function checkAnErrorIsReportedByFileAndLine(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const bad = vscode.Uri.joinPath(root, 'bad.cpp');
	await vscode.workspace.fs.writeFile(bad, new TextEncoder().encode('int main() { nope; }\n'));
	try {
		await vscode.commands.executeCommand(COMMANDS.build);
		const last = api.builds.last();
		const output = last?.output ?? '';
		record(
			'a broken file fails the build and the output names file, line and column',
			last?.ok === false && /bad\.cpp:1:\d+: error:/.test(output),
			output.split('\n').find((line: string) => line.includes('error:')) ?? `ok=${String(last?.ok)} ${last?.error ?? ''}`
		);
		// A stale hex beside a failed build is the one that gets flashed by mistake, and a stale ELF the one debugged.
		const left = (await Promise.all(Object.values(OUTPUTS).map(async (name) => ((await exists(vscode.Uri.joinPath(root, name))) ? name : null)))).filter(Boolean);
		record('a failed build removes the previous hex, map and ELF', left.length === 0, left.length ? `left: ${left.join(', ')}` : Object.values(OUTPUTS).join(', '));

		const marked = vscode.languages.getDiagnostics(bad);
		const error = marked.find((diagnostic) => diagnostic.severity === vscode.DiagnosticSeverity.Error);
		record(
			'the error is in the Problems panel at its file, line and column',
			error?.range.start.line === 0 && error.range.start.character === 'int main() { '.length && /'nope'/.test(error.message),
			error ? `${error.range.start.line}:${error.range.start.character} ${error.message}` : `${marked.length} markers on bad.cpp`
		);
		// CODAL's headers exist only inside the compiler, so a marker on one would name no real file.
		const markedFiles = vscode.languages.getDiagnostics().filter(([, list]) => list.length > 0).map(([uri]) => uri);
		const missing = (await Promise.all(markedFiles.map(async (uri) => ((await exists(uri)) ? null : uri.path)))).filter(Boolean);
		record('every marker is on a file the user has', missing.length === 0, missing.join(', ') || markedFiles.map((uri) => uri.path).join(', '));
	} finally {
		await remove(bad);
	}
	await vscode.commands.executeCommand(COMMANDS.build);
	const left = vscode.languages.getDiagnostics(bad);
	record('a build without the error removes its marker', api.builds.last()?.ok === true && left.length === 0, `${left.length} markers on bad.cpp`);
}

/**
 * A build is of the code on screen, not the last version saved. Only a real editor has a dirty
 * buffer, so this is the one place the behaviour can be shown at all.
 */
async function checkUnsavedEditsAreBuilt(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const main = vscode.Uri.joinPath(root, FILES.main);
	const original = await vscode.workspace.fs.readFile(main);
	try {
		const document = await vscode.workspace.openTextDocument(main);
		const editor = await vscode.window.showTextDocument(document);
		await editor.edit((builder) => builder.insert(new vscode.Position(0, 0), 'this is not C++;\n'));
		if (!document.isDirty) {
			record('Build compiles the editor\'s text, not the file on disk', false, 'the edit did not leave the document dirty');
			return;
		}

		await vscode.commands.executeCommand(COMMANDS.build);
		const output = api.builds.last()?.output ?? '';
		record(
			'Build compiles the editor\'s text, not the file on disk',
			api.builds.last()?.ok === false && /main\.cpp:1:\d+: error:/.test(output),
			output.split('\n').find((line: string) => line.includes('error:')) ?? 'the edited buffer compiled clean, so it was not what was built'
		);
		record('Build saved the edited file', !document.isDirty, `isDirty=${String(document.isDirty)} after the build`);
	} finally {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await vscode.workspace.fs.writeFile(main, original);
	}
}

/** Two Builds at once: the first is cancelled, the second writes; both return normally. */
async function checkTheNewestBuildWins(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const hex = vscode.Uri.joinPath(root, OUTPUTS.hex);
	await remove(hex);

	const started = Date.now();
	await Promise.all([vscode.commands.executeCommand(COMMANDS.build), vscode.commands.executeCommand(COMMANDS.build)]);
	const elapsed = Date.now() - started;

	const last = api.builds.last();
	record('two overlapping builds settle and the newest writes the hex', last?.ok === true && (await exists(hex)), `${elapsed} ms for both`);

	// Called directly, since a command drops the result: Flash is the caller that needs to know.
	const [older, newer] = await Promise.all([api.builds.build({ quiet: true }), api.builds.build({ quiet: true })]);
	record(
		'the older of two overlapping builds says a newer one took over, and the newer hands back the hex',
		older.hex === undefined && older.superseded && newer.hex !== undefined,
		`older: ${summariseResult(older)}; newer: ${summariseResult(newer)}`
	);
}

/**
 * Completions through the real provider and worker, of the editor's unsaved text: CODAL's members
 * with their documentation and every parameter, a variable only that text declares, a CODAL macro.
 */
async function checkCompletionsComeFromTheCompiler(root: vscode.Uri): Promise<void> {
	const main = vscode.Uri.joinPath(root, FILES.main);
	const original = await vscode.workspace.fs.readFile(main);
	const document = await vscode.workspace.openTextDocument(main);
	const editor = await vscode.window.showTextDocument(document);
	// After `uBit.init();`, a declaration and then the line each check types into.
	const line = 7;
	// VS Code Web saves an edit after a second by default, and CI's completions take longer than that.
	const settings = vscode.workspace.getConfiguration('files');
	await settings.update('autoSave', 'off', vscode.ConfigurationTarget.Global);
	await editor.edit((builder) => builder.insert(new vscode.Position(6, 0), '    int myOwnValue = 3;\n    \n'));
	const labelOf = (item: vscode.CompletionItem) => (typeof item.label === 'string' ? item.label : item.label.label);
	const complete = async (text: string, at = text.length) => {
		await editor.edit((builder) => builder.replace(document.lineAt(line).range, text));
		const started = Date.now();
		const list = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', main, new vscode.Position(line, at));
		return { items: list.items, took: `${Date.now() - started} ms, ${list.items.length} items` };
	};
	try {
		const display = await complete('    uBit.display.');
		const scroll = display.items.find((item) => labelOf(item) === 'scroll');
		const label = scroll && typeof scroll.label !== 'string' ? scroll.label : undefined;
		record(
			'uBit.display. lists scroll with CODAL\'s documentation and every parameter',
			document.isDirty && /^Scrolls the given string/.test(String(scroll?.documentation)) && /delay/.test(label?.detail ?? ''),
			`${display.took}, unsaved ${String(document.isDirty)}; scroll${label?.detail ?? ''}: ${String(scroll?.documentation)}`
		);
		const own = await complete('    myOwn');
		record('a variable only the unsaved text declares completes', own.items.some((item) => labelOf(item) === 'myOwnValue'), own.took);
		const macro = await complete('    MICROBIT_ID_');
		record('a CODAL event ID completes', macro.items.some((item) => labelOf(item) === 'MICROBIT_ID_BUTTON_A'), macro.took);
		const called = await complete('    uBit.display.scr("hi");', '    uBit.display.scr'.length);
		const named = called.items.find((item) => labelOf(item) === 'scroll')?.insertText;
		record('a function whose brackets already follow is inserted by name alone', named === 'scroll', `inserts ${JSON.stringify(named)}`);
		const include = await complete('#include "MicroBit.');
		const header = include.items.find((item) => labelOf(item) === 'MicroBit.h');
		const from = header?.range instanceof vscode.Range ? header.range.start.character : undefined;
		record('an included file\'s name replaces everything after the quote', from === '#include "'.length, `${include.took}, from character ${String(from)}`);
	} finally {
		await vscode.commands.executeCommand('workbench.action.files.revert');
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await vscode.workspace.fs.writeFile(main, original);
		await settings.update('autoSave', undefined, vscode.ConfigurationTarget.Global);
	}
}

/** Other settings compile CODAL in the worker once, and a codal.json the package refuses builds nothing. */
async function checkCodalJsonSettingsTakeEffect(root: vscode.Uri, api: ExtensionApi): Promise<void> {
	const { target, config } = JSON.parse(CODAL_JSON);
	try {
		await write(root, FILES.codalJson, JSON.stringify({ target, config: { ...config, MICROBIT_BLE_ENABLED: 1 } }, null, 4));
		const started = Date.now();
		await vscode.commands.executeCommand(COMMANDS.build);
		const first = api.builds.last();
		record(
			'other settings in codal.json compile CODAL, then the program',
			first?.ok === true && first.codal > 0 && (await exists(vscode.Uri.joinPath(root, OUTPUTS.hex))),
			`ok=${String(first?.ok)}, ${first?.codal ?? 0} CODAL steps in ${Date.now() - started} ms ${first?.error ?? ''}`
		);

		await vscode.commands.executeCommand(COMMANDS.build);
		const second = api.builds.last();
		record('the same settings again reuse that CODAL', second?.ok === true && second.codal === 0, `${second?.codal ?? 'no'} CODAL steps`);

		await write(root, FILES.codalJson, JSON.stringify({ target: { ...target, branch: 'master' }, config }, null, 4));
		await vscode.commands.executeCommand(COMMANDS.build);
		// The wording is the CODAL package's: here only that a line explains and the JSON to write follows.
		const refused = api.builds.last();
		const [explanation = '', ...detail] = (refused?.error ?? '').split('\n');
		record(
			'a codal.json naming another CODAL is refused with what to write',
			refused?.ok === false && refused.codal === 0 && /"target"/.test(explanation) && detail.join('\n').includes(target.branch),
			refused?.error ?? `ok=${String(refused?.ok)}`
		);
	} finally {
		await write(root, FILES.codalJson, CODAL_JSON);
	}
}

const summariseResult = (result: BuildResult) =>
	result.hex === undefined ? `no hex, superseded=${String(result.superseded)}` : `${result.hex.length} characters`;

/**
 * The cross-extension seam, from this side: Flash builds and hands the hex back
 * with the board `connect()` answered as `expect`. The manager's half is
 * stubbed, since the real `connect()` ends at a device chooser on web and a
 * drive search on desktop, neither of which a headless run can answer.
 */
async function checkAFlashHandsTheManagerWhatItBuilt(api: ExtensionApi): Promise<void> {
	const name = 'Flash builds the project and hands the manager the hex with the board as expect, named MICROBIT.hex';
	const board: BoardInfo = { version: 'V2', serialNumber: 'integration-test' };
	let connects = 0;
	let received: { hex: HexSource; expect: BoardInfo | undefined; name: string | undefined } | undefined;

	const manager = linkTo({
		connect: () => {
			connects += 1;
			return Promise.resolve(board);
		},
		flashHex: (hex, options) => {
			received = { hex, expect: options?.expect, name: options?.name };
			return Promise.resolve(true);
		},
	});

	try {
		await flash(manager, api.builds)();
	} catch (error) {
		record(name, false, `Flash threw: ${String(error)}`);
		return;
	}

	const hex = typeof received?.hex === 'string' ? received.hex : undefined;
	record(
		name,
		connects === 1 && hex !== undefined && hex.startsWith(':') && received?.expect === board && received.name === 'MICROBIT.hex',
		`connect() called ${connects} time(s), flashHex got ${hex ? `${hex.length} characters` : 'nothing'}, ` +
			`expect ${received?.expect === board ? 'is the board connect() answered' : JSON.stringify(received?.expect)}, ` +
			`name ${JSON.stringify(received?.name)}`
	);
}

/** CODAL builds for a V2, and the manager writes a plain hex to whatever answered, so this side has to refuse. */
async function checkAV1IsRefusedRatherThanFlashed(api: ExtensionApi): Promise<void> {
	let flashes = 0;
	const manager = linkTo({
		connect: () => Promise.resolve({ version: 'V1', serialNumber: 'integration-test' }),
		flashHex: () => {
			flashes += 1;
			return Promise.resolve(true);
		},
	});

	await flash(manager, api.builds)();
	record('a micro:bit V1 is refused rather than flashed with a V2 image', flashes === 0, `flashHex called ${flashes} time(s)`);
}

/** A manager whose board calls are the stub's and whose everything else is unused. */
const linkTo = (half: Partial<MicrobitManagerApi>) => ({
	api: () => half as MicrobitManagerApi,
	canDebug: () => true,
	status: { registered: true, problem: undefined },
});

async function checkCreateProject(root: vscode.Uri): Promise<void> {
	const folder = vscode.Uri.joinPath(root, 'new-project');
	await remove(folder);
	await vscode.workspace.fs.createDirectory(folder);
	const names = async () => (await vscode.workspace.fs.readDirectory(folder)).map(([name]) => name).sort().join(', ');
	try {
		await vscode.commands.executeCommand(COMMANDS.createProject, folder);
		record(
			'Create Project writes source/main.cpp and codal.json into the folder it is given',
			(await read(folder, FILES.main)) === TEMPLATE && (await read(folder, FILES.codalJson)) === CODAL_JSON,
			`${folder.path}: ${await names()}`
		);

		// Again, over files that were changed: both are kept, and the command still returns.
		const mine = '// mine\n';
		await write(folder, FILES.main, mine);
		await write(folder, FILES.codalJson, '{}\n');
		await vscode.commands.executeCommand(COMMANDS.createProject, folder);
		record(
			'Create Project leaves an existing project alone',
			(await read(folder, FILES.main)) === mine && (await read(folder, FILES.codalJson)) === '{}\n',
			await names()
		);

		// An older project keeps main.cpp at its root, and must not gain a second main() in source/.
		await remove(folder);
		await write(folder, 'main.cpp', mine);
		await vscode.commands.executeCommand(COMMANDS.createProject, folder);
		record('Create Project leaves a project with main.cpp at its root alone', (await names()) === 'main.cpp', await names());
	} finally {
		// The command opened the file; deleting it from under an editor logs an error.
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await remove(folder);
	}
}

/** Each check already printed itself, so the tail is the verdict, not a second copy of the log. */
function summarise(): void {
	if (failures.length > 0) throw new Error(`failed: ${failures.join('; ')}`);
	console.log('[test] ALL PASSED');
}
