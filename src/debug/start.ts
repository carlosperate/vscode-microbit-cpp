/**
 * The Debug command: a debug build, then the micro:bit Manager's debugger on it, which flashes the
 * hex and attaches. CODAL's sources open read-only under `codal:`, from the compiler's payload.
 */
import * as vscode from 'vscode';

import type { Builds } from '../build/build';
import type { Compiler } from '../build/compiler';
import { CODAL_SCHEME, PRODUCT } from '../config';
import { log } from '../log';
import type { ManagerLink } from '../manager/link';
import { debugConfiguration } from './configuration';

const DECODER = new TextDecoder();

export function registerCodalSources(context: vscode.ExtensionContext, compiler: Compiler): void {
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider(CODAL_SCHEME, {
			provideTextDocumentContent: async (uri) => DECODER.decode(await compiler.codalSource(uri.path)),
		})
	);
}

export const debug =
	(manager: ManagerLink, builds: Builds) =>
	async (): Promise<void> => {
		if (!manager.canDebug()) return;
		// Quiet: the session starting is the outcome, not the files beside the sources.
		const built = await builds.build({ debug: true, quiet: true });
		if (built.hex === undefined) {
			if (built.superseded) {
				void vscode.window.showInformationMessage(`${PRODUCT}: Debug stopped, because a newer build started before this one finished.`);
			}
			return;
		}
		// False when VS Code or the manager refused, and each has said why.
		if (!(await vscode.debug.startDebugging(built.folder, debugConfiguration(built.prefixes)))) log('The debug session did not start');
	};
