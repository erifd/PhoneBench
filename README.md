# Phonebench

Run Android phones on a Windows PC and test your Android Studio projects on them, without owning a phone.

Phonebench has three parts:

| Part | What it does |
| --- | --- |
| **The app** | Creates and runs the phones, and builds and installs your projects |
| **The Android Studio plugin** | Lets you do that from inside Android Studio |
| **The AI helper** | Answers questions about the app and explains errors, on your own PC |

The phones run on Google's official Android Emulator. They copy the screen size and approximate density of real models, but all of them run Google's version of Android. A Galaxy here does not have Samsung's One UI.

## What you need

- Windows 10 or 11, 64-bit
- About 10 GB of free disk space for the first phone
- Windows Hypervisor Platform turned on, in Windows Features. Without it phones are very slow or won't start.
- Android Studio, to build projects and use the plugin. Phonebench also uses its copy of Java.
- Node.js 22.12 or newer, only to run from source or build the exe

## Install

**As an exe:** double-click `build-exe.cmd`. It creates `Phonebench.exe`, a single file you can move anywhere. The finished exe doesn't need Node or this folder. Run the script again after changing the code.

**From source:**

```
npm install
npm start
```

In PowerShell, use `npm.cmd` if `npm` is blocked.

## Run your first app

1. Click **New device**, pick a phone and an Android version, and click **Create device**. The first one downloads 2 to 3 GB from Google.
2. Click **Browse** and choose your project's top folder.
3. Click **Build and run**.

## What everything in the app does

### The bench

| Item | What it does |
| --- | --- |
| Phones | Click one to select it. They are drawn to scale, and running ones show a live preview. The phone itself opens in its own window. |
| New device | Creates a phone from 24 presets or a custom size, with Android 7 to 17 |
| Settings | Changes the Android SDK folder, the Java used for builds and how the cat behaves, and adds a desktop shortcut |
| Ask the cat | Opens the AI helper |
| The cat | Click it for a tip about what to do next. It also reacts to what you do. |

### The selected phone

| Button | What it does |
| --- | --- |
| Start / Stop | Turns the phone on or off. Phones are meant to keep running if you close Phonebench. |
| More, phone on | Rotate, switch dark mode, save a screenshot, install an APK |
| More, phone off | Start without saved state (a cold boot), erase and start fresh, delete the phone |

### Your app

| Item | What it does |
| --- | --- |
| Project / Browse | The Android project to build |
| Module | The part of the project that builds the app, usually `app` |
| Variant | The build type, usually `debug` |
| Build and run | Builds with Gradle, starts the phone if needed, then installs and opens the app |
| Add to Android Studio | Shows how to install the plugin, and whether it is connected |

### The log

Shows builds, installs and your app's own messages. Red lines are errors. **Filter** searches it and **Clear** empties it.

## The Android Studio plugin

The plugin file is `studio-plugin/phonebench-studio.jar`. It was built and tested with Android Studio 2025.2.2, and needs that version or newer.

### Install the plugin

1. Open Phonebench once, so the plugin can find it.
2. In Android Studio, open **File > Settings > Plugins**.
3. Click the gear, then **Install Plugin from Disk**.
4. Choose `phonebench-studio.jar`, click **OK**, and restart if asked.
5. Open your Android project.

If you use only the exe, click **Add to Android Studio** in Phonebench to find its copy of the plugin file.

### What it adds

| Item | What it does |
| --- | --- |
| Phonebench in the run menu | Added automatically to Android projects. Press the green Run button: Android Studio builds the app, and Phonebench installs and opens it. If Phonebench or the phone is off, Run starts it. |
| Phonebench panel, right edge | Lists your phones and shows a live picture of the selected one |
| Build and Run | Same as the green Run button with Phonebench selected |
| Start / Stop | Turns the selected phone on or off |
| Open / Show Phonebench | Opens the app, or brings it to the front |
| Open (project name) | Appears when the open project isn't an Android project, and opens one that is |
| Edit Configurations > Phonebench | Sets the phone, module, build variant and project folder |

### Breakpoints

Phonebench runs apps without a debugger. To use breakpoints, start the phone in the panel, choose your normal **app** configuration in Android Studio, pick that phone in the device menu and press Debug.

### Without the plugin

Click **Add to Android Studio**, then **Add without the plugin**. You get only the run menu entry, not the panel.

## The AI helper

Uses [Ollama](https://ollama.com) to run an AI model on your PC. It's free, needs no account, and your questions and logs stay on the PC.

- If Ollama or a model is missing, the chat offers to install them. That is about 4 GB to download and needs about 9 GB free.
- Answers are based on `docs/guide.md`. Edit that file to change what the helper knows. Each `##` heading is one topic.
- After an error, **Explain the last error** sends it the red log lines.
- Without Ollama, the chat shows the matching part of the guide instead.
- The model is small and can be wrong.

## If something goes wrong

| Problem | Try this |
| --- | --- |
| Red bar about hardware acceleration | Turn on Windows Hypervisor Platform and restart. Virtualization may also need turning on in the BIOS. |
| Android Studio only shows "Add Configuration" | The open project isn't an Android project. Open the right one from the Phonebench panel. |
| The panel says Phonebench is out of date | Update Phonebench, or rebuild the exe, and open it again |
| "No Java found" | Install Android Studio, or choose a JDK 17 or newer in Settings |
| The app won't install because of native code | Add `x86_64` to `abiFilters`, or use a phone with Google services and Android 11 or newer |
| Windows warns about the exe | It isn't code-signed. Click **More info > Run anyway**. |

`docs/guide.md` covers more.

## Where things are stored

| Location | Contents |
| --- | --- |
| `%LOCALAPPDATA%\Android\Sdk` | The emulator and Android versions, shared with Android Studio. Can be changed in Settings. |
| `%USERPROFILE%\.android\avd` | The phones and everything on them |
| `%APPDATA%\Phonebench` | Settings and the project list |
| `%USERPROFILE%\.phonebench` | Files that connect Phonebench and Android Studio |

## For developers

| Path | Contents |
| --- | --- |
| `main.js`, `preload.js` | The Electron main process and its bridge to the window |
| `lib/` | Downloads, phones, the emulator, Gradle builds, the Android Studio link and the AI helper |
| `ui/` | The window: `app.js` for logic, `art.js` for the bench, `cat.js` for the cat |
| `data/` | Phone presets, and a saved list of Android versions for when Google's can't be reached |
| `docs/guide.md` | The guide the AI helper answers from |
| `studio-plugin/` | The plugin's source, build script and built file |
| `test/` | Tests. Run them with `npm test`. |

**How the plugin connects:** while Phonebench is open, it runs a small server that only this PC can reach. Each session has a new secret token, saved in `%USERPROFILE%\.phonebench`, and requests without it are refused.

**Rebuilding the plugin:** run `studio-plugin/build.sh "/path/to/Android Studio"` on Linux, macOS or WSL with JDK 21 or newer. Then install the new file in Android Studio.

## Credits

- Android Emulator and Android system images by Google, downloaded under Google's license terms
- Minecraftia font by [Andrew Tyler](http://andrewtyler.net), under the Creative Commons Attribution-ShareAlike license
- Ollama, and Llama 3.2 by Meta
