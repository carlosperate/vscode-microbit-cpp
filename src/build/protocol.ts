/**
 * The messages between the extension host and the compiler worker. The worker
 * has no `vscode` and no filesystem, so it asks the host for every shipped file
 * by name. On the desktop it could read them itself; paying one hop there keeps
 * the two hosts differing only in how they start a worker.
 */
import type { CompleteOptions, CompletionRecord, Optimisation, Result, SourcePrefixes, Step } from 'microbit-clang-wasm-codal';

/**
 * User files by workspace-relative path. **Key order is link order**, because the compiler package
 * numbers the objects in the order it is handed them. Anything that rebuilds this on the way to the
 * worker has to preserve it, or the same sources stop giving the same binary.
 */
export type Files = Record<string, Uint8Array>;

/** One tool run, as the compiler package reports it, minus the hex bytes. */
export type StepReport = Omit<Step, 'stdout'>;

/**
 * What a build produced. Deliberately not the package's `steps`, `output` and `diagnostics`: the
 * host has already had every step as its own message, so repeating them here would send the whole
 * of the compiler's stderr a second time. The ELF arrives transferred, not copied, with the
 * prefixes its debug information names sources under.
 */
export type BuildOutcome = Omit<Result, 'steps' | 'output' | 'diagnostics'> & { prefixes: SourcePrefixes };

/** Each kind of completion record without the line it was read from, which a list never shows. */
export type CompletionReport = CompletionRecord extends infer Kind ? (Kind extends unknown ? Omit<Kind, 'text'> : never) : never;

/** Where to complete: the file as named in `files`, a line from 1 and a column in bytes from 1. */
export type Position = Omit<CompleteOptions, 'signal'>;

export type ToWorker =
	/** `optimisation` is for the user's files, the recipe's own level when absent. */
	| { type: 'build'; id: number; files: Files; optimisation?: Optimisation }
	| { type: 'complete'; id: number; files: Files; at: Position }
	/** One of CODAL's sources, by the name the debug information gives it. */
	| { type: 'source'; id: number; path: string }
	| { type: 'cancel'; id: number }
	/** The reply to an asset request: the bytes, or why there are none. */
	| { type: 'asset'; id: number; bytes?: Uint8Array; error?: string };

export type FromWorker =
	/** Sent as soon as the worker is listening, so the host knows the script loaded at all. */
	| { type: 'ready' }
	/** A request for a shipped file, as a path under `dist/assets/`. */
	| { type: 'asset'; id: number; name: string }
	| { type: 'step'; id: number; step: StepReport }
	| { type: 'done'; id: number; outcome: BuildOutcome }
	| { type: 'completed'; id: number; completions: CompletionReport[] }
	| { type: 'source'; id: number; bytes: Uint8Array }
	| { type: 'failed'; id: number; message: string; aborted: boolean }
	/** The worker itself is broken rather than one build, so the host drops it and starts another. */
	| { type: 'crash'; reason: string };
