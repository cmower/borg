export const codeLanguages = [
  ['plaintext','Plain text'], ['python','Python'], ['cpp','C++'], ['c','C'],
  ['javascript','JavaScript'], ['typescript','TypeScript'], ['json','JSON'],
  ['bash','Shell / Bash'], ['css','CSS'], ['xml','HTML / XML'], ['sql','SQL'],
  ['yaml','YAML'], ['java','Java'], ['rust','Rust'], ['go','Go'], ['markdown','Markdown'],
];
export function codeLanguage(language) {
  const value=String(language||'plaintext').toLowerCase();
  return ({'c++':'cpp',cxx:'cpp',cc:'cpp',py:'python',python3:'python',js:'javascript',node:'javascript',ts:'typescript',sh:'bash',shell:'bash',html:'xml',yml:'yaml',md:'markdown',text:'plaintext'})[value] || value;
}
export const executableLanguages = new Set(['python','javascript','cpp','c']);
