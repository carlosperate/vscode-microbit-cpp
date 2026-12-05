/**
 * Debugging the folder's program: a debug build, then the micro:bit Manager's debugger on it, which
 * flashes the hex and attaches. The build runs in a configuration resolver, so F5, Run and Debug
 * and the Debug command all get it. CODAL's sources open read-only under `codal:`.
 */
import * as vscode from 'vscode';

import { findSources, type Builds } from '../build/build';
import { hasSource } from '../build/collect';
import type { Compiler } from '../build/compiler';
import { pickFolder } from '../build/folder';
import { CODAL_SCHEME, DEBUG_TYPE, OUTPUTS, PRODUCT } from '../config';
import { log } from '../log';
import type { ManagerLink } from '../manager/link';
import { launchConfiguration, withBuild } from './configuration';

const DECODER = new TextDecoder();

export function registerCodalSources(context: vscode.ExtensionContext, compiler: Compiler): void {
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider(CODAL_SCHEME, {
			provideTextDocumentContent: async (uri) => DECODER.decode(await compiler.codalSource(uri.path)),
		})
	);
}

/** After the manager's own resolver and VS Code's variables, so the paths are whole URIs. */
export function registerBuildBeforeDebug(context: vscode.ExtensionContext, builds: Builds): void {
	context.subscriptions.push(
		vscode.debug.registerDebugConfigurationProvider(DEBUG_TYPE, {
			resolveDebugConfigurationWithSubstitutedVariables: async (folder, config) => {
				if (!folder || !(await wantsBuild(folder, config))) return config;
				// Quiet: the session starting is the outcome, not the files beside the sources.
				const built = await builds.build({ debug: true, quiet: true, folder });
				if (built.hex !== undefined) return withBuild(config, folder.uri.toString(), built.prefixes);
				if (built.superseded) {
					void vscode.window.showInformationMessage(`${PRODUCT}: Debug stopped, because a newer build started before this one finished.`);
				}
				// Undefined stops the session quietly; null would open launch.json.
				return undefined;
			},
		})
	);
}

/**
 * A launch of the folder's ELF, flashing the folder's hex, in a folder of C++ sources. A launch.json
 * configuration with no `hex` debugs the board's program as it is; F5's default leaves `hex` out in
 * a folder never built, and is built.
 */
async function wantsBuild(folder: vscode.WorkspaceFolder, config: vscode.DebugConfiguration): Promise<boolean> {
	const names = (path: unknown, name: string) => typeof path === 'string' && asUri(path) === vscode.Uri.joinPath(folder.uri, name).toString();
	if (config.request !== 'launch' || !names(config.program, OUTPUTS.elf)) return false;
	if (config.hex === undefined && inLaunchJson(folder, config)) return false;
	if (config.hex !== undefined && !names(config.hex, OUTPUTS.hex)) return false;
	// A build finding no sources deletes the outputs, and a prebuilt ELF and hex are not ours to delete.
	return hasSource((await findSources(folder)).uris);
}

/** As the manager reads a path: desktop VS Code gives a file as its plain path. */
const asUri = (path: string) => (/^[a-z][a-z0-9+.-]+:/i.test(path) ? path : vscode.Uri.file(path).toString());

/** F5 fills in a default only where launch.json has no configurations, so one named there is the user's. */
const inLaunchJson = (folder: vscode.WorkspaceFolder, config: vscode.DebugConfiguration) =>
	(vscode.workspace.getConfiguration('launch', folder.uri).get<unknown[]>('configurations') ?? []).some(
		(entry) => (entry as { name?: unknown } | null)?.name === config.name
	);

export const debug = (manager: ManagerLink) => async (): Promise<void> => {
	if (!manager.canDebug()) return;
	const folder = await pickFolder('run Debug C++ Project');
	if (!folder) return;
	// False when the build failed, or VS Code or the manager refused, and each has said why.
	if (!(await vscode.debug.startDebugging(folder, launchConfiguration()))) log('The debug session did not start');
};
