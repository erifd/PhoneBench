'use strict';
// Installs Ollama and Llama the way the app does, then asks one question. Run by the GitHub workflow.
const helper = require('../lib/helper');

(async () => {
  let last = '';
  await helper.setup((p) => { if (p.text !== last) console.log(last = p.text); });
  const s = await helper.status();
  if (s.state !== 'ready') throw new Error(`The helper is ${s.state}`);
  let answer = '';
  await helper.ask({ model: s.model, question: 'How do I run my app?', history: [], log: '' }, (t) => { answer += t; });
  if (!answer.trim()) throw new Error('No answer');
  console.log(`${s.model}: ${answer}`);
  helper.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
