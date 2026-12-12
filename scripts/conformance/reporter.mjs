// node:test reporter that records every test outcome as JSON lines (name, file, status).
// Used by scripts/conformance/run.mjs; the evidence is the executed result, never a declared one.
export default async function* jsonl(source) {
  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { name, file, nesting, skip, todo } = event.data;
    if (nesting > 0 && !name.includes('[')) continue;
    const status = skip || todo ? 'SKIP' : event.type === 'test:pass' ? 'PASS' : 'FAIL';
    yield `${JSON.stringify({ name, file: file ? file.replace(/\\/g, '/').replace(/^.*?\/(packages|adapters|scripts|apps)\//, '$1/') : null, status })}\n`;
  }
}
