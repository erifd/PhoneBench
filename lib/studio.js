'use strict';
// Links Android Studio to Phonebench: a run configuration in the project builds the app
// with Gradle inside Studio, then a small local server here installs and opens it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const xcode = require('./xcode');
const { isWin } = require('./platform');

const home = () => process.env.PHONEBENCH_HOME || path.join(os.homedir(), '.phonebench');
const xml = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function writeScript() {
  fs.mkdirSync(home(), { recursive: true });
  const file = path.join(home(), 'phonebench.gradle');
  fs.writeFileSync(file, fs.readFileSync(path.join(__dirname, 'phonebench.gradle')));
  return file;
}

function configXml({ script, module, variant }) {
  const params = `--init-script "${script.replace(/\\/g, '/')}" -Pphonebench.module=${module} -Pphonebench.variant=${variant}`;
  return `<component name="ProjectRunConfigurationManager">
  <configuration default="false" name="Phonebench" type="GradleRunConfiguration" factoryName="Gradle">
    <ExternalSystemSettings>
      <option name="executionName" />
      <option name="externalProjectPath" value="$PROJECT_DIR$" />
      <option name="externalSystemIdString" value="GRADLE" />
      <option name="scriptParameters" value="${xml(params)}" />
      <option name="taskDescriptions">
        <list />
      </option>
      <option name="taskNames">
        <list>
          <option value="phonebenchRun" />
        </list>
      </option>
      <option name="vmOptions" />
    </ExternalSystemSettings>
    <ExternalSystemDebugServerProcess>false</ExternalSystemDebugServerProcess>
    <ExternalSystemReattachDebugProcess>false</ExternalSystemReattachDebugProcess>
    <DebugAllEnabled>false</DebugAllEnabled>
    <RunAsTest>false</RunAsTest>
    <method v="2" />
  </configuration>
</component>
`;
}

/** Add (or update) the Phonebench entry in a project's run menu. */
function connect({ dir, module, variant }) {
  if (!/^[\w.:-]*$/.test(module)) throw new Error('Unknown module.');
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(variant)) throw new Error('Build variant should look like "debug" or "freeDebug".');
  const file = path.join(dir, '.idea', 'runConfigurations', 'Phonebench.xml');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, configXml({ script: writeScript(), module, variant }));
  return file;
}

/**
 * The local API used by the run configuration and the Android Studio plugin.
 * `command` reopens Phonebench while it is closed. `api` has run, status, screen, start, stop, select, show and seen.
 */
function serve(command, api) {
  const token = crypto.randomBytes(24).toString('hex');
  const good = Buffer.from(token);
  const body = async (req) => {
    let text = '';
    for await (const d of req.setEncoding('utf8')) { text += d; if (text.length > 1e5) throw new Error('Too long'); }
    return JSON.parse(text || '{}');
  };
  const server = http.createServer(async (req, res) => {
    const sent = Buffer.from(String(req.headers['x-phonebench-token'] || ''));
    // Browsers always send Origin on cross-site posts; Gradle and the plugin never do.
    if (req.headers.origin || sent.length !== good.length || !crypto.timingSafeEqual(sent, good)) { res.writeHead(403).end(); return; }
    if (req.headers['x-phonebench-client'] === 'studio') api.seen?.();
    const url = new URL(req.url, 'http://localhost');
    const route = `${req.method} ${url.pathname}`;
    try {
      if (route === 'GET /ping') res.end('ok');
      else if (route === 'GET /status') res.setHeader('Content-Type', 'application/json').end(JSON.stringify(await api.status()));
      else if (route === 'GET /screen') res.end(await api.screen(url.searchParams.get('id')));
      else if (['POST /start', 'POST /stop', 'POST /select', 'POST /show'].includes(route)) {
        await api[url.pathname.slice(1)](String((await body(req)).id || ''));
        res.end('ok');
      } else if (route === 'POST /xcode' && api.xcode) {
        await api.xcode(await body(req));
        res.end('ok');
      } else if (route === 'POST /run') {
        const job = await body(req);
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const line = (o) => res.write(`${JSON.stringify(o)}\n`);
        try { line({ done: true, text: await api.run(job, (t) => line({ text: t })) }); } catch (e) { line({ done: false, text: e.message }); }
        res.end();
      } else res.writeHead(404).end();
    } catch (e) { if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(e.message); }
  });
  server.requestTimeout = 0;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      writeScript();
      if (!isWin) xcode.writeScript(home(), command);
      fs.writeFileSync(path.join(home(), 'app.json'), JSON.stringify({ command }));
      fs.writeFileSync(path.join(home(), 'session.json'), JSON.stringify({ port: server.address().port, token }), { mode: 0o600 });
      resolve(server);
    });
  });
}

module.exports = { connect, serve, home };
