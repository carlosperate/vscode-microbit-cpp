# BBC micro:bit C++ for VS Code

![The extension in VS Code with code completions and CODAL documentation](assets/screenshot.png)

Write, run and debug C++ programs for the **BBC micro:bit V2** in VS Code.
The extension includes a compiler, debugger, and
[CODAL](https://github.com/lancaster-university/codal-microbit-v2),
(micro:bit's C++ abstraction layer), so no other tools or applications are
needed.

## Run your first program

Install this extension in VS Code on your computer or in
[VS Code for the Web](https://vscode.dev/). On the web, use Chrome or Edge
to connect to your board via WebUSB.

1. Choose **File → Open Folder** and open an empty folder.
2. Press **F1** and search for **Create C++ Project**. Run it to open
   the example in `source/main.cpp`.
3. Plug in your micro:bit with a USB cable.
4. Click the **BBC micro:bit C++** icon on the left of VS Code, then
   **Flash C++ project**. Choose your board if prompted.

**HELLO WORLD** should scroll across the LEDs. Press button **A** once
while the message scrolls. You'll see **1** when it finishes.

**Try your own message.** Find this line in `main.cpp`, change the text
between the quotes, save the file and click **Flash C++ project** again.

```cpp
uBit.display.scroll("HELLO WORLD");
```

## Sidebar options

- **Build micro:bit C++ project**: Check your code and create `MICROBIT.hex`
  without a board.
- **Flash C++ project**: Build your program and run it on your micro:bit.
- **Open serial terminal**: Read messages your program sends over USB.
- **Debug C++ project**: Pause your program with breakpoints and inspect it.

Click **Show all actions** for more commands. The
[BBC micro:bit Manager](https://github.com/carlosperate/vscode-microbit-manager)
extension installs automatically and handles the USB connection.

## Get suggestions as you type

Type `uBit.display.` to see the available functions. Highlight `scroll`
and press **Ctrl+Space** while the list is open to show its documentation.
Press **Tab** to fill in the call.

<img src="assets/scroll-completions.png" width="800" alt="VS Code showing scroll suggestions on the left and the selected function’s documentation on the right">

## Debug the example

1. In the example, click to the left of the line number next to
   `presses = presses + 1;`. The red dot is a **breakpoint**, it tells
   the debugger where to pause.
2. Click **Debug C++ project** or press **F5**.
3. Press **A** on the micro:bit and wait for the message to finish scrolling.
4. When the program pauses, find `presses` in **Variables**. Click
   **Step Over** to run that line and watch the number go up.
5. Press **F5** to continue.

<img src="assets/debug.png" width="800" alt="VS Code paused at the button A check on line 12, with presses at 0 and a breakpoint on line 13">

## Troubleshooting

- **Build failed?**
  - Open **View → Problems** and click the first error to go to the line
    in your code. Errors appear after you build.
- **Need more build details?**
  - Open **View → Output** and choose **BBC micro:bit C++** from the list.
    This also shows errors and warnings from CODAL.
- **Can't connect?**
  - Check that your USB cable carries data, not just power.
    You can also build the project and manually copy `MICROBIT.hex` to the
    `MICROBIT` USB drive.
- **Suggestions stopped appearing?**
  - Check the line above for an unfinished expression, or other errors like a
    missing `;`.

## Project options

<details>
<summary>Choose which files to build</summary>

The extension builds all `.cpp`, `.cc` and `.cxx` files in your project
folder and its subfolders. To skip files or folders, open **Settings**
and search for `bbcmicrobit-cpp.build.exclude`.

Each build also creates `MICROBIT.elf` for debugging and `MICROBIT.map`
for inspecting memory use. Only `MICROBIT.hex` goes on the board.

</details>

<br>

<details>
<summary>Enable Bluetooth or change CODAL settings</summary>

Open `codal.json` in your project folder. To enable Bluetooth, find
`MICROBIT_BLE_ENABLED` under `config` and change its value from `0` to `1`.

The first build after changing these settings can take an extra 15 to 30
seconds while the extension rebuilds CODAL. It reuses that build until you
close or reload the VS Code window.

</details>

<br>

<details>
<summary>Change how the debugger builds your program</summary>

Debug builds turn optimisation off (`-O0`) so you can follow your code
line by line. Press **F1** and search for either command.

- **BBC micro:bit C++: Set Debug Build Optimisation...** saves your choice
  for this folder.
- **BBC micro:bit C++: Debug Build C++ Project** creates a debug build
  without starting the debugger.

</details>

## Current limitation

- Only **micro:bit V2** and **CODAL v0.3.5** are supported.
- The board supports up to five breakpoints at a time (six in total, but
  stepping through code uses a breakpoint).
- The compiler can use nearly 1 GB of memory. Closing or reloading the
  VS Code window frees it.

## Licence

Extension under the [MIT licence](LICENSE).
See [LICENSES.md](LICENSES.md) for the licences of the compiler,
its libraries and CODAL.
