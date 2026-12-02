/// <reference path="./text.d.ts" />
import codal from '../../template/codal.json';
import main from '../../template/source/main.cpp' with { type: 'text' };

/**
 * What Create Project writes, as paths below its folder: the layout of CODAL's own samples, and of
 * `template/`, which the build also copies into `test/workspace`. Unit tests cannot import this file,
 * since vitest parses the `.cpp` as JavaScript.
 */
export const FILES = { main: 'source/main.cpp', codalJson: 'codal.json' } as const;

/** The program a new project starts from. */
export const TEMPLATE = main;

/** The settings the prebuilt CODAL was compiled with, so a new project's first build compiles none of CODAL. */
export const CODAL_JSON = `${JSON.stringify(codal, null, 4)}\n`;
