// MDX files may start with ESM `import` / `export` lines that marked would render as text.
// Drop those lines for the preview, but never inside fenced code blocks, where they are
// example code the author wants shown.
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

export function stripMdxStatements(md: string): string {
  let fence = ''; // the opening fence while inside a code block
  return md.split('\n').filter(line => {
    const m = FENCE.exec(line);
    if (fence) {
      // A closing fence uses the same character, is at least as long, and has nothing after it.
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.slice(m[0].length).trim() === '') fence = '';
      return true;
    }
    if (m && !(m[1][0] === '`' && line.slice(m[0].length).includes('`'))) { fence = m[1]; return true; }
    return !/^(import|export)\s/.test(line);
  }).join('\n');
}
