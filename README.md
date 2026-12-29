# Phonebench

Runs Android phones on a Windows PC and installs your Android Studio projects on them. It uses Google's official Android Emulator.

- `npm install`, then `npm start` to run it. Settings can add a desktop shortcut.
- How to use it: `docs/guide.md`. The AI helper answers from this file, so edit it to change what the helper knows. Each `##` heading is one topic.
- The AI helper needs [Ollama](https://ollama.com/download), which is free and runs locally.
- The Android Studio plugin is `studio-plugin/phonebench-studio.jar`. Rebuild it with `studio-plugin/build.sh "/path/to/Android Studio"` (needs JDK 21 or newer).
- `npm test` for the tests
- Double-click `build-exe.cmd` to build `Phonebench.exe`, a single file you can move anywhere.
