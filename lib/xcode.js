'use strict';
// Links Xcode to Phonebench. Xcode has no plugins that can run apps, so this adds a "Phonebench" scheme
// to a project instead. Xcode builds the app, then the scheme's script hands it to Phonebench.
const fs = require('fs');
const path = require('path');

const SCHEME = 'Phonebench';
const xml = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '&#10;');
const unquote = (s) => (s.startsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s);

/** The apps a project makes: their target ids, names and products. */
function appTargets(text) {
  const value = '("(?:[^"\\\\]|\\\\.)*"|[^\\s;"]+)';
  const files = new Map([...text.matchAll(new RegExp(`^\\s*(\\w+)(?: /\\*.*?\\*/)? = \\{\\s*isa = PBXFileReference;[^}]*?\\bpath = ${value};`, 'gm'))].map((m) => [m[1], unquote(m[2])]));
  const found = [];
  for (const m of text.matchAll(/^\s*(\w+)(?: \/\*.*?\*\/)? = \{\s*isa = PBXNativeTarget;([\s\S]*?)\n\s*\};/gm)) {
    const get = (k) => { const v = m[2].match(new RegExp(`\\b${k} = ${value}`)); return v && unquote(v[1]); };
    if (get('productType') !== 'com.apple.product-type.application' || !get('name')) continue;
    found.push({ id: m[1], name: get('name'), product: files.get(get('productReference')) || `${get('name')}.app` });
  }
  return found;
}

function schemeXml(target, container, script) {
  const ref = `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${xml(target.id)}" BuildableName="${xml(target.product)}" BlueprintName="${xml(target.name)}" ReferencedContainer="container:${xml(container)}"></BuildableReference>`;
  const after = script ? `
    <PostActions>
      <ExecutionAction ActionType="Xcode.IDEStandardExecutionActionsCore.ExecutionActionType.ShellScriptAction">
        <ActionContent title="Open in Phonebench" scriptText="${xml(script)}">
          <EnvironmentBuildable>${ref}</EnvironmentBuildable>
        </ActionContent>
      </ExecutionAction>
    </PostActions>` : '';
  // Without something to run, Xcode only builds, and Phonebench does the rest.
  const run = () => (script ? `<MacroExpansion>${ref}</MacroExpansion>` : `<BuildableProductRunnable runnableDebuggingMode="0">${ref}</BuildableProductRunnable>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">${after}
    <BuildActionEntries>
      <BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">${ref}</BuildActionEntry>
    </BuildActionEntries>
  </BuildAction>
  <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"></TestAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES">${run()}</LaunchAction>
  <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES">${run()}</ProfileAction>
  <AnalyzeAction buildConfiguration="Debug"></AnalyzeAction>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"></ArchiveAction>
</Scheme>
`;
}

/** Add (or update) the Phonebench scheme in a project. `scheme` is the one chosen in Phonebench. */
function connect(dir, scheme) {
  const container = fs.readdirSync(dir).sort().find((n) => n.endsWith('.xcodeproj'));
  if (!container) throw new Error('This folder has a workspace but no Xcode project. Choose the folder with the .xcodeproj in it.');
  const proj = path.join(dir, container);
  const targets = appTargets(fs.readFileSync(path.join(proj, 'project.pbxproj'), 'utf8'));
  const target = targets.find((t) => t.name === scheme) || targets[0];
  if (!target) throw new Error('This Xcode project does not make an app.');
  const shared = path.join(proj, 'xcshareddata', 'xcschemes');
  let users = [];
  try { users = fs.readdirSync(path.join(proj, 'xcuserdata')).map((u) => path.join(proj, 'xcuserdata', u, 'xcschemes')); } catch { /* never opened */ }
  fs.mkdirSync(shared, { recursive: true });
  // Xcode only makes up the usual schemes while a project has none of its own, so keep one for each app.
  for (const t of targets) {
    const file = `${t.name.replace(/[/:]/g, '-')}.xcscheme`;
    if (![shared, ...users].some((d) => fs.existsSync(path.join(d, file)))) fs.writeFileSync(path.join(shared, file), schemeXml(t, container));
  }
  // Does nothing on a Mac without Phonebench, so the project can still be shared.
  const script = 'run="$HOME/.phonebench/phonebench-xcode.sh"\nif [ -x "$run" ]; then "$run"; fi\n';
  const file = path.join(shared, `${SCHEME}.xcscheme`);
  fs.writeFileSync(file, schemeXml(target, container, script));
  return file;
}

/** Write the script that the scheme runs. `command` opens Phonebench while it is closed. */
function writeScript(home, command) {
  const file = path.join(home, 'phonebench-xcode.sh');
  const quoted = command.map((c) => `'${c.replace(/'/g, "'\\''")}'`).join(' ');
  const text = fs.readFileSync(path.join(__dirname, 'phonebench-xcode.sh'), 'utf8').replace(/\r\n/g, '\n').replace('__COMMAND__', () => quoted);
  // Swap in a new file instead of changing the old one: the script may be running right now, waiting for
  // Phonebench to open, and the Mac's shell reads a script bit by bit.
  fs.writeFileSync(`${file}.new`, text, { mode: 0o755 });
  fs.chmodSync(`${file}.new`, 0o755);
  fs.renameSync(`${file}.new`, file);
  return file;
}

module.exports = { SCHEME, appTargets, connect, writeScript };
