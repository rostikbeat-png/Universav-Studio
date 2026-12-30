// The browser uses a JS implementation behind a TypeScript declaration. Resolve both
// independently so a renamed or missing action cannot hide behind studio.d.ts.
import assert from 'node:assert/strict';
import ts from 'typescript';

const program = ts.createProgram(['src/studio.js', 'web/studio.ts'], {
  allowJs: true, noEmit: true, types: [], module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true,
});
const checker = program.getTypeChecker();
const source = program.getSourceFile('src/studio.js');
const client = program.getSourceFile('web/studio.ts');
const api = client.statements.find(s => ts.isInterfaceDeclaration(s) && s.name.text === 'Studio');
const value = source.statements.filter(ts.isVariableStatement)
  .flatMap(s => [...s.declarationList.declarations]).find(d => d.name.getText(source) === 'studio');
const actual = checker.getTypeAtLocation(value.initializer);
const expected = checker.getTypeAtLocation(api);
const names = type => type.getProperties().map(p => p.name).sort();
assert.deepEqual(names(actual), names(expected));
const actions = type => checker.getTypeOfSymbolAtLocation(type.getProperty('actions'), source);
const implemented = actions(actual);
const declared = actions(expected);
assert.ok(declared.getProperties().length > 0);
assert.deepEqual(names(implemented), names(declared));
for (const action of implemented.getProperties()) {
  assert.ok(checker.getTypeOfSymbolAtLocation(action, source).getCallSignatures().length, action.name);
}
const groups = value.initializer.properties.find(p => p.name?.getText(source) === 'actions');
const seen = new Set();
for (const spread of groups.initializer.properties) {
  assert.ok(ts.isSpreadAssignment(spread), 'Keep UI actions in feature modules');
  const group = checker.getTypeAtLocation(spread.expression);
  assert.ok(group.getProperties().length, spread.getText(source));
  for (const name of names(group)) {
    assert.ok(!seen.has(name), 'Action defined in multiple modules: ' + name);
    seen.add(name);
  }
}
console.log('PASS', seen.size, 'studio actions match the React API with no duplicate names');
