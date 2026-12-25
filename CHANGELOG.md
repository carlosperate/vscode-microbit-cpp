# Release Notes

## v0.6.3 - Unreleased

- Flash lists the hex filename (`MICROBIT.hex`) in the flashing progress window
  (via micro:bit Manager v0.7.0 or later).
- Added an `--oldest-vscode` flag to run the desktop tests on the oldest VS Code
  supported.

## v0.6.2 - 2026/12/05

- Starter project updated to also count button A presses, to some something
  more than the standard hello world, more places to put a breakpoint.
- F5, the Run and Debug button and a `launch.json` configuration build the
  project before debugging it, like the "Debug C++ project" button. 
- A `launch.json` configuration without `"hex"` still debugs the program on
  the micro:bit as it is, and a folder with no `.cpp` files is never built.

## v0.6.1 - 2026/12/01

- Fix issue unpacking the manager with Windows.

## v0.6.0 - 2026/12/01

- New "Debug C++ project" button: builds the project at `-O0`, flashes it and
  stops at your breakpoints, with the BBC micro:bit Manager's debugger (0.4.0
  or later). Stepping into CODAL shows its source, read-only.
- Every build creates `MICROBIT.elf` beside `MICROBIT.hex`, for debuggers.
- New "Debug Build C++ Project" command, building at `-O0` without debugging.
- New "Set Debug Build Optimisation..." command to choose that level.
- Needs VS Code 1.103 or later, the first desktop version that can run the
  debugger.
- Ignore private underscore members when deciding regenerate list.
- Faster completions, and CODAL's sources while debugging, by updating
  `microbit-clang-wasm-codal` to version 0.305.0-alpha.7

## v0.5.0 - 2026/10/09

- Completions from compiler, picking a function types its required arguments.
- The completions list follows `codal.json`, so `DEVICE_BLE: 0` takes
  `uBit.bleManager` out of it without rebuilding CODAL.
- Inside `#include "…"` the list holds the files that can be included.

## v0.4.0 - 2026/10/02

- You can now change `codal.json` settings to rebuild CODAL.
- A `codal.json` the build cannot follow (e.g. `target` for another CODAL
  version) stops the build with an error message and "show output" button.
- The output channel shows the full compiler output for your files which
  might highlight issues from CODAL's headers included.
  The Problems panel shows only issues with the workspace files.
- The output channel is in colour: errors, warnings and notes in your theme's
  colours, the long command lines dimmed. Blank lines to separate builds.
- The output channel leaves out the warnings CODAL's own headers raise, about
  45 per file, and says how many it left out.
- Every `.cpp` file is compiled before a build stops, so two broken files
  show both files' errors.

## v0.3.1 - 2026/09/30

- Update button text
- Fix project description images not loading on vscode.dev.
- Added to the sidebar panel a "Show all actions" link under the buttons.
  It opens the micro:bit manager's menu that can also be triggered from the
  status bar.
- `Create C++ Project` now writes a `codal.json` and a `source/main.cpp`, the
  layout of CODAL's own samples. A project that already has a `main.cpp`, in
  `source/` or beside `codal.json`, is left as it is.

## v0.3.0 - 2026/09/19

- Sidebar panel is no longer shared with other micro:bit extensions.
  It is now a dedicated panel for this one.
- Its commands are still in the micro:bit menu in the status bar.

## v0.2.0 - 2026/09/17

- Added extension icon
- This extension uses
  [BBC micro:bit Manager](https://github.com/carlosperate/vscode-microbit-manager),
  which is installed with it and owns the connection to the board,
  the serial terminal and the shared panel. Same as MicroPython extension.
- Added a C++ section to the shared BBC micro:bit side panel, with
  buttons to build the project, flash it, and open the serial terminal.
- Added combined `npm run test:all` command to run all tests.

## v0.1.0 - 2026/09/13

Preview release.

- Compiles the C++ files in a workspace folder with a prebuilt CODAL v0.3.5.
- The compiler is Arm Toolchain for Embedded 21.1.1's Clang as WebAssembly.
- Included command to create a project.
