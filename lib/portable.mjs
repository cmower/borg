// Interpreter paths can contain home directories. They belong to this machine,
// not to copies downloaded for transfer. Leave local saves and revisions intact.
export function portableDocumentJSON(document) {
  return JSON.stringify(document, (key, value) => key === 'pythonInterpreter' ? undefined : value);
}
