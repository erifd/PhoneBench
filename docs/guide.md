# Phonebench guide

## What Phonebench is
Phonebench runs Android phones on your Windows PC or Mac so you can test apps without owning a phone. It uses Google's official Android Emulator. Each phone opens in its own window, and the bench shows a small live preview of it.
The phones copy the screen size and density of real models, but they all run Google's version of Android. A Galaxy on the bench does not have Samsung's One UI.

## Quick start
1. Click New device, pick a phone and an Android version, then click Create device.
2. Click Browse and choose your Android Studio project's top folder.
3. Click Build and run. Phonebench starts the phone, builds the app, installs it and opens it.

## Create a phone
Click New device at the top. Pick a phone on the left, then an Android version. Click Create device.
The first time, you accept Google's license and Phonebench downloads the emulator and that Android version. That is usually 2 to 3 GB. Later phones with the same version need no download.
For a size that is not listed, pick Custom size at the bottom of the phone list and type the width, height and density.

## Which Android version to pick
Pick the newest one that does not say "16 KB memory pages" unless you need to test that. Versions with 16 KB pages can crash apps whose native libraries are not built for them.
To test older phones, pick the version that matches your app's minSdk.

## Google services, Play Store or plain Android
Google services is best for development. It has Google Maps and sign-in APIs and allows root access.
Google services and Play Store is closest to a phone from a shop, but has no root access.
Plain Android is the smallest and has no Google services.

## Memory and storage
4 GB of memory suits most phones. Choose 2 GB if your computer has 8 GB of memory or less, or if everything feels slow. Memory and storage are set when you create the phone. To change them, create a new phone.

## Downloads and disk space
Downloads come from Google and are checked before use. Pause download keeps what you have. Create the same phone again and it picks up where it stopped.
If it says there is not enough disk space, free some space on the drive that holds the Android SDK folder. An Android version needs around 10 GB free while it unpacks.

## Start and stop a phone
Click a phone on the bench to select it, then press Start or Stop in the side panel. The first start can take a few minutes. Later starts are faster because the phone saves its state.
Phones keep running if you close Phonebench. Open it again to control them.

## The More menu
While the phone is on, More has Rotate, Switch dark mode, Save screenshot and Install an APK.
While the phone is off, More has Start without saved state, Erase and start fresh, and Delete device.
Start without saved state is a cold boot. Try it when a phone is frozen or acting strangely. Erase and start fresh removes all its apps and data.

## Add your project
Click Browse and choose the top folder of the project, the one you open in Android Studio. It has a settings.gradle or settings.gradle.kts file and gradlew.bat inside.
If it says there is no Gradle wrapper, open the project once in Android Studio and let it sync.

## Module and variant
Module is the part of the project that builds the app. It is usually called app.
Variant is the build type. Leave it on debug unless your project has product flavors, for example freeDebug. Release builds usually will not install unless they are signed.

## Build and run
Build and run builds the project with Gradle, starts the selected phone if it is off, installs the app and opens it. The log at the bottom then shows the app's own messages. Press Cancel build to stop.
The first build of a project can take several minutes because Gradle downloads what it needs.

## Connect Android Studio with the plugin
Phonebench has a plugin for Android Studio. In Phonebench, click Add to Android Studio to see where the plugin file is, then:
1. In Android Studio, open Settings, then Plugins. Settings is in the File menu on Windows and in the Android Studio menu on a Mac.
2. Click the gear at the top, then Install Plugin from Disk.
3. Choose phonebench-studio.jar, click OK, and restart Android Studio if it asks.
4. Open your Android project. The Phonebench panel is on the right edge.
It connects by itself whenever Phonebench is open.

## Run from Android Studio
With the plugin installed, choose Phonebench in the menu next to the green Run button and press Run. You can also press Build and Run in the Phonebench panel. Android Studio builds the app and it opens on the phone selected in the panel. If Phonebench or the phone is off, Run starts it.
The panel lists your phones, starts and stops them, and shows a live picture of the one that is on.
To always use one phone, or to change the module or build variant, open Edit Configurations and choose Phonebench.

## Phonebench is missing in Android Studio, or it says Add Configuration
If the panel is missing, check that the plugin is installed and switched on in Android Studio's Settings under Plugins, then restart Android Studio.
If the menu next to Run says Add Configuration, the open project is not an Android project. The Phonebench panel says so and offers a button to open your Android project instead.
If the panel says Phonebench is out of date, update Phonebench and open it again.
If you cannot install plugins, click Add to Android Studio, then Add without the plugin. That adds only a Phonebench entry to the run menu.

## Debugging with breakpoints
Running with Phonebench does not attach the debugger. To use breakpoints, start the phone in Phonebench, then in Android Studio choose your normal app configuration, pick that phone in the device menu and press the bug icon.

## Reading the log
The log at the bottom shows builds, installs and your app's messages. Red lines are errors and brown lines are warnings. Type in Filter to search it. Clear empties it.
When a build fails, look for the first red line that starts with "e:" or the text after "What went wrong". That is usually the real cause.

## The build failed
Read the first red line in the log. Common causes:
A line starting with "e:" is a mistake in the Kotlin code. It names the file and line number.
"Could not resolve" means Gradle could not download a library. Check the internet connection and the library's name and version.
"SDK location not found" means the project cannot find the Android SDK. Open the project in Android Studio once, or check local.properties.
"Unsupported class file major version" or a Java version error means the Java version does not suit the project's Gradle. Choose another Java folder in Settings.

## The app will not install
If a copy signed with a different key is already on the phone, uninstall that copy on the phone first.
If a newer version is already installed, uninstall it first.
If it has no matching native code, add your computer's type to abiFilters: x86_64 for Windows and Intel Macs, arm64-v8a for Macs with an Apple chip. On Windows and Intel Macs, a phone with Google services and Android 11 or newer can often run ARM apps too.
If the phone's Android version is lower than the app's minSdk, use a phone with a newer version.

## The app crashes when it opens
Look at the red lines in the log. Find "Caused by" and the first line that mentions your own package name. That shows the file and line that crashed.

## A phone is slow or will not start
If a red bar at the top says hardware acceleration is off on Windows, open Windows Features, turn on Windows Hypervisor Platform and restart. Virtualization may also need to be turned on in the BIOS. On a Mac it is built in, so update macOS and restart if you see the bar.
Otherwise try More, Start without saved state. Close other heavy programs, or create a phone with less memory.

## No Java found
Builds need Java. Phonebench uses the copy inside Android Studio automatically. If it is not found, install Android Studio, or open Settings and choose a JDK 17 or newer folder under Java for builds.

## Settings
Android SDK folder is where the emulator and Android versions are stored. Use the same folder as Android Studio so both share phones and downloads.
Java for builds is the JDK used by Gradle.
Cat chooses whether the cat talks, helps quietly or sleeps.
On Windows, Add desktop shortcut puts Phonebench on your desktop. On a Mac, keep it in Applications and drag it to the Dock.

## Debug logs and reports
Turn on Debug logs in Settings when something goes wrong and the log doesn't say why. Phonebench then writes down every program it runs and the emulator gives full details. Make the problem happen again, then click Save debug report. It makes one text file with the logs, recent emulator crashes and facts about the computer. Read it before you share it, because it can include folder names and your app's log. Turn Debug logs off again afterwards.

## The bench and the cat
Phones are drawn to scale and the holes in the wall are 1 cm apart. The window shows the time of day. Click the cat for a quick tip about what to do next. The cat sleeps when every phone is off.

## The AI helper
Ask the cat opens a chat. It uses Ollama, a free program that runs AI models on your own computer. There is no account and no cost, and your questions and log stay on your computer.
If Ollama is missing, click Install Ollama and Llama in the chat. Phonebench downloads both from their makers, about 4 GB on Windows or 2.3 GB on a Mac, and sets them up. Pause keeps what was downloaded. It needs about 9 GB of free disk space on Windows or 5 GB on a Mac, and a Mac needs macOS 14 or newer.
Answers are based on this guide, but the AI is small and can be wrong. Without Ollama, the chat shows the matching part of this guide instead.
Pick a different model in the menu at the top of the chat. Bigger models answer better but more slowly.

## iPhones and iPads on a Mac
On a Mac, Phonebench can also run iPhones and iPads. It cannot on Windows, because Apple's simulator only runs on Macs.
It needs Xcode, which is free in the App Store. Install it, open it once and let it finish setting up. Then click New device and set Kind of phone to iPhone or iPad. If there is no iOS version yet, Phonebench asks Xcode to download it.
Click Browse and choose the folder with your Xcode project. Pick a scheme, then click Build and run. The More button works as it does for Android, but installs apps built for the simulator, which end in .app. App Store apps and .ipa files do not run.
To rotate an iPhone, use the controls on its own window.

## Connect Xcode
This works on a Mac. Click Browse and choose the folder of your Xcode project, then click Add to Xcode. It adds a scheme called Phonebench to the project.
In Xcode, click the scheme name at the top and choose Phonebench. Choose any iPhone simulator next to it, then press Run. Xcode builds the app, and Phonebench installs and opens it on the phone you selected. Phonebench opens by itself if it was closed.
To make a new iPhone app, use File, New, Project in Xcode, then add it to Phonebench the same way.
For breakpoints, choose your app's normal scheme and pick your Phonebench iPhone from the device list in Xcode.
There is no plugin for Xcode, because Apple only allows ones that edit text.

## Android files on an external drive
Android files are large, so on a Mac you can keep them on an external drive. The emulator and the phones need the APFS format. On an exFAT drive the emulator can get stuck or crash.
Formatting a drive as APFS in Disk Utility erases it. To keep what is on it, make an APFS disk image on the drive instead: in Disk Utility choose File, New Image, Blank Image, save it on the drive, choose the APFS format and the sparse bundle disk image type. Open the image, make a folder in it, and choose that folder as the Android SDK folder in Settings. Open the image again after each restart, before Phonebench.
Phones are kept in the .android folder in your home folder, not in the SDK folder. If you moved that to another drive, it needs APFS too.

## Phonebench on a Mac
Download Phonebench-mac.dmg. The same file works on Macs with an Apple chip and on Intel Macs. Open it and drag Phonebench into Applications.
The first time, macOS says it cannot check the app. Click Done, open System Settings, Privacy and Security, scroll down and click Open Anyway.
Macs with an Apple chip run ARM phones, like most real phones, so the list of Android versions differs a little from Windows.
