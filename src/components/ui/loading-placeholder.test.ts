import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { LOADING_PLACEHOLDER_ATTR } from './loading-placeholder';

/**
 * Guard for #497: every placeholder a page shows while its data streams in carries
 * `data-loading-placeholder`, because the bar at the top keeps going until none is
 * left in `<main>`. A placeholder without it ends the bar while the page still waits.
 *
 * The source is parsed with TypeScript, not searched with a regex: each `<Suspense>`
 * in `src/app` and `src/components`, and each `loading.tsx`, is followed to the
 * outermost element its placeholder renders. That element must have
 * `{...loadingPlaceholder}` or the attribute itself. A fallback that is a component
 * is followed to its `function` (in the same file, or the file it is imported from).
 * A fallback written any other way (a variable, a condition) fails, so it can't slip
 * past unchecked.
 */

const ROOTS = ['src/app', 'src/components'];

/**
 * The boundaries left out on purpose: outside `<main>`, or rendering nothing. Each
 * file lists how many of its fallbacks are left out, so a new one there is checked.
 */
const LEFT_OUT: Record<string, { count: number; why: string }> = {
  'src/app/[lang]/layout.tsx': {
    count: 2,
    why: 'The commit signal (renders nothing) and the nav, both outside <main>.',
  },
  'src/app/[lang]/music/talents/[talentId]/page.tsx': {
    count: 1,
    why: 'A redirect that renders nothing: `fallback={null}`.',
  },
  'src/components/SiteFooter/SiteFooter.tsx': {
    count: 1,
    why: "The footer's language switch, outside <main>; it shows real links, not a placeholder.",
  },
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!name.endsWith('.tsx') || /\.(test|stories)\.tsx$/.test(name)) return [];
    return [path];
  });
}

const parsed = new Map<string, ts.SourceFile>();
function parse(path: string): ts.SourceFile {
  let file = parsed.get(path);
  if (!file) {
    file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    parsed.set(path, file);
  }
  return file;
}

function visit(node: ts.Node, each: (node: ts.Node) => void) {
  each(node);
  node.forEachChild((child) => visit(child, each));
}

type Element = ts.JsxElement | ts.JsxSelfClosingElement;

function openingOf(element: Element) {
  return ts.isJsxElement(element) ? element.openingElement : element;
}

function unwrap(expression: ts.Expression): ts.Expression {
  let node = expression;
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  return node;
}

function hasMark(element: Element): boolean {
  return openingOf(element).attributes.properties.some((attribute) =>
    ts.isJsxSpreadAttribute(attribute)
      ? attribute.expression.getText() === 'loadingPlaceholder'
      : attribute.name.getText() === LOADING_PLACEHOLDER_ATTR,
  );
}

/** Where a component used in `file` is declared: the same file, or its import. */
function declarationFile(name: string, file: ts.SourceFile): ts.SourceFile | null {
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    if (!bindings.elements.some((element) => element.name.text === name)) continue;
    const from = (statement.moduleSpecifier as ts.StringLiteral).text;
    const base = from.startsWith('@/')
      ? resolve('src', from.slice(2))
      : resolve(dirname(file.fileName), from);
    const path = [`${base}.tsx`, join(base, 'index.tsx')].find(existsSync);
    return path ? parse(path) : null;
  }
  return file;
}

/** The outermost element a function component returns, or null when it can't tell. */
function returnedElement(name: string, file: ts.SourceFile): Element | null {
  let found: Element | null = null;
  for (const statement of file.statements) {
    if (!ts.isFunctionDeclaration(statement) || statement.name?.text !== name) continue;
    visit(statement, (node) => {
      if (found || !ts.isReturnStatement(node) || !node.expression) return;
      const value = unwrap(node.expression);
      if (ts.isJsxElement(value) || ts.isJsxSelfClosingElement(value)) found = value;
    });
  }
  return found;
}

/** Whether a placeholder carries the mark, following a component to what it renders. */
function marked(element: Element, file: ts.SourceFile, seen = new Set<string>()): boolean {
  if (hasMark(element)) return true;
  const tag = openingOf(element).tagName.getText();
  if (!/^[A-Z]\w*$/.test(tag) || seen.has(tag)) return false;
  seen.add(tag);
  const home = declarationFile(tag, file);
  const inner = home ? returnedElement(tag, home) : null;
  return inner !== null && home !== null && marked(inner, home, seen);
}

interface Boundary {
  where: string;
  marked: boolean;
}

function boundariesOf(file: ts.SourceFile): Boundary[] {
  const found: Boundary[] = [];
  visit(file, (node) => {
    if (!(ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))) return;
    if (openingOf(node).tagName.getText() !== 'Suspense') return;
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const where = `${file.fileName}:${line}`;
    const fallback = openingOf(node).attributes.properties.find(
      (attribute): attribute is ts.JsxAttribute =>
        ts.isJsxAttribute(attribute) && attribute.name.getText() === 'fallback',
    );
    const initializer = fallback?.initializer;
    const value =
      initializer && ts.isJsxExpression(initializer) && initializer.expression
        ? unwrap(initializer.expression)
        : null;
    found.push({
      where,
      marked:
        value !== null &&
        (ts.isJsxElement(value) || ts.isJsxSelfClosingElement(value)) &&
        marked(value, file),
    });
  });
  return found;
}

describe('loading placeholders (#497)', () => {
  const files = ROOTS.flatMap((root) => sourceFiles(root));

  it('finds the boundaries it checks', () => {
    // A scan that finds nothing would pass anything.
    expect(files.flatMap((path) => boundariesOf(parse(path))).length).toBeGreaterThan(10);
  });

  it('marks every Suspense fallback, except the ones left out on purpose', () => {
    const unmarked = new Map<string, string[]>();
    for (const path of files) {
      const missing = boundariesOf(parse(path)).filter((boundary) => !boundary.marked);
      if (missing.length > 0) {
        unmarked.set(
          path,
          missing.map((boundary) => boundary.where),
        );
      }
    }
    const unexpected = [...unmarked].flatMap(([file, wheres]) =>
      wheres.length === (LEFT_OUT[file]?.count ?? 0) ? [] : wheres,
    );
    expect(unexpected).toEqual([]);
    // A file left out that has changed: look at it again.
    for (const [file, { count }] of Object.entries(LEFT_OUT)) {
      expect(unmarked.get(file)?.length ?? 0, file).toBe(count);
    }
  });

  it('marks every loading.tsx', () => {
    const loadings = sourceFiles('src/app').filter((path) => path.endsWith('/loading.tsx'));
    expect(loadings.length).toBeGreaterThan(0);
    for (const path of loadings) {
      const file = parse(path);
      const exported = file.statements.find(
        (statement): statement is ts.FunctionDeclaration =>
          ts.isFunctionDeclaration(statement) &&
          (statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ?? false),
      );
      const name = exported?.name?.text;
      const element = name ? returnedElement(name, file) : null;
      expect(element !== null && marked(element, file), path).toBe(true);
    }
  });

  it('catches a fallback without the mark', () => {
    const file = ts.createSourceFile(
      'probe.tsx',
      `function Skeleton() { return <div aria-busy="true" />; }
       function Marked() { return <div {...loadingPlaceholder} />; }
       const a = <Suspense fallback={<div className="h-4" />} />;
       const b = <Suspense fallback={<Skeleton />} />;
       const c = <Suspense fallback={<Marked />} />;
       const d = <Suspense fallback={<div data-loading-placeholder="" />} />;
       const e = <Suspense fallback={placeholder} />;`,
      ts.ScriptTarget.Latest,
      true,
    );
    expect(boundariesOf(file).map((boundary) => boundary.marked)).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
  });
});
