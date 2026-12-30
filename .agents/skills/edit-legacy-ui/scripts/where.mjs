// Inspect the actual ES modules without loading the studio or its sound bank.
// node .agents/skills/edit-legacy-ui/scripts/where.mjs commit
// node .agents/skills/edit-legacy-ui/scripts/where.mjs --module actions/timeline
import { readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import ts from 'typescript';

const [name, moduleName] = process.argv.slice(2);
const files = ['src', 'web'].flatMap(dir => readdirSync(dir, { recursive: true })
  .filter(file => /\.(?:m?js|tsx?)$/.test(file) && !file.endsWith('.d.ts'))
  .map(file => resolve(dir, file)));
const options = {
  allowJs: true, noEmit: true, noLib: true, types: [], jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
};
const program = ts.createProgram(files, options);
const checker = program.getTypeChecker();
const pathOf = file => relative('.', file.fileName).replaceAll('\\', '/');
const modules = files.map(file => program.getSourceFile(file)).filter(Boolean);
const unalias = symbol => symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

if (name === '--module') {
  const file = modules.find(f => pathOf(f).replace(/^src\//, '').replace(/\.[^.]+$/, '') === moduleName);
  if (!file) {
    console.error('Use a name such as mixing, actions/timeline or web/studio');
    process.exit(2);
  }
  console.log(pathOf(file));
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement)) console.log(statement.getText(file));
  }
  const symbol = checker.getSymbolAtLocation(file);
  if (symbol) console.log('Exports', checker.getExportsOfModule(symbol).map(s => s.name).join(', '));
  console.log('Imported or re-exported by');
  for (const other of modules) {
    for (const stmt of other.statements) {
      if ((ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) && stmt.moduleSpecifier &&
          checker.getSymbolAtLocation(stmt.moduleSpecifier) === symbol && symbol) {
        console.log('  ' + pathOf(other), stmt.getText(other));
      }
    }
  }
} else if (name) {
  // Resolve import aliases and avoid matching names hidden by a function parameter.
  const targets = new Set();
  for (const file of modules) {
    const symbol = checker.getSymbolAtLocation(file);
    if (!symbol) continue;
    for (const entry of checker.getExportsOfModule(symbol)) {
      if (entry.name === name) targets.add(unalias(entry));
    }
  }
  if (!targets.size) console.log('No exported symbol', name, '— use git grep for local names.');
  for (const file of modules) {
    if (!targets.size) break;
    const lines = file.text.split('\n'), hits = new Set();
    function visit(node) {
      if (ts.isIdentifier(node)) {
        const symbol = ts.isShorthandPropertyAssignment(node.parent)
          ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
        if (targets.has(unalias(symbol))) hits.add(file.getLineAndCharacterOfPosition(node.getStart(file)).line);
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    for (const line of hits) console.log(pathOf(file) + ':' + (line + 1), lines[line].trim().slice(0, 130));
  }
} else console.log('Usage: where.mjs <exported name> | --module <module>');
