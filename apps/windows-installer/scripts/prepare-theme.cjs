const fs = require('node:fs');
const path = require('node:path');

async function prepareTheme() {
  const { themeVariables, DEFAULT_PALETTE } = await import('../../../frontend/src/lib/theme-palettes.ts');
  const css = ['light', 'dark'].map(mode => {
    const vars = themeVariables(DEFAULT_PALETTE, mode === 'dark');
    return 'body[data-theme="' + mode + '"] {\n' +
      Object.entries(vars).map(([key, value]) => '  --' + key + ': ' + value + ';').join('\n') +
      '\n  color-scheme: ' + mode + ';\n}\n';
  }).join('\n');
  const dest = path.resolve(__dirname, '../assets');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'theme.css'), '/* Generated from the Connect Hub panel theme. */\n' + css);
}
prepareTheme().catch(error => { console.error(error); process.exitCode = 1; });
