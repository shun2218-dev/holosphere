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
 * Guard for #618 too: each of them is inside `<OnlyInServerHtml>`, so a navigation keeps
 * the page being left and never shows it. There is no `loading.tsx`, which Next would
 * show on every navigation.
 *
 * The source is parsed with TypeScript, not searched with a regex: each `<Suspense>`
 * in `src/app` and `src/components` must have `<OnlyInServerHtml>` as its fallback, and
 * what is in it is followed to the outermost element it renders. That element must have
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
  'src/app/[lang]/lives/[slug]/page.tsx': {
    count: 1,
    why: '「本日開催」 (#660), which most days aren’t: a placeholder would come and go for nothing.',
  },
  'src/app/[lang]/music/talents/[talentId]/page.tsx': {
    count: 1,
    why: 'A redirect that renders nothing: `fallback={null}`.',
  },
  'src/components/SiteNav/PageQuery.tsx': {
    count: 1,
    why: "Reads the page's query for the header and the footer; it renders nothing.",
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

/**
 * Every outermost element a function component returns: one per `return` in its own
 * body (not in a function inside it). `return null` renders nothing and is skipped;
 * a `return` of anything else (a condition, a variable) is `null` in the list, which
 * counts as unmarked. An empty list means the function was not found.
 */
function returnedElements(name: string, file: ts.SourceFile): (Element | null)[] {
  const found: (Element | null)[] = [];
  const walk = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) {
      const value = unwrap(node.expression);
      if (ts.isJsxElement(value) || ts.isJsxSelfClosingElement(value)) found.push(value);
      else if (value.kind !== ts.SyntaxKind.NullKeyword) found.push(null);
    }
    node.forEachChild(walk);
  };
  for (const statement of file.statements) {
    if (!ts.isFunctionDeclaration(statement) || statement.name?.text !== name) continue;
    statement.body?.forEachChild(walk);
  }
  return found;
}

/**
 * Whether a placeholder carries the mark, following a component to what it renders:
 * every `return` of it must be marked. The mark on a component is only a prop, which it
 * may not pass on, so there it doesn't count.
 */
function marked(element: Element, file: ts.SourceFile, seen = new Set<string>()): boolean {
  const tag = openingOf(element).tagName.getText();
  const isComponent = /^[A-Z]\w*$/.test(tag);
  if (!isComponent) return hasMark(element);
  if (seen.has(tag)) return false;
  const home = declarationFile(tag, file);
  const inner = home ? returnedElements(tag, home) : [];
  const followed = new Set(seen).add(tag);
  return (
    home !== null &&
    inner.length > 0 &&
    inner.every((element) => element !== null && marked(element, home, followed))
  );
}

interface Boundary {
  where: string;
  marked: boolean;
}

const SERVER_ONLY = 'OnlyInServerHtml';

/** The one element inside `<OnlyInServerHtml>`, or null when the fallback is anything else. */
function serverOnlyPlaceholder(fallback: ts.Expression | null): Element | null {
  if (!fallback || !ts.isJsxElement(fallback)) return null;
  if (fallback.openingElement.tagName.getText() !== SERVER_ONLY) return null;
  const inside = fallback.children.filter(
    (child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces),
  );
  const [only] = inside;
  if (inside.length !== 1) return null;
  return ts.isJsxElement(only) || ts.isJsxSelfClosingElement(only) ? only : null;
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
    const placeholder = serverOnlyPlaceholder(value);
    found.push({ where, marked: placeholder !== null && marked(placeholder, file) });
  });
  return found;
}

describe('loading placeholders (#497)', () => {
  const files = ROOTS.flatMap((root) => sourceFiles(root));

  it('finds the boundaries it checks', () => {
    // A scan that finds nothing would pass anything.
    const found = files.filter((path) => boundariesOf(parse(path)).length > 0);
    expect(found).toContain('src/components/PageLoading/PageSuspense.tsx');
    expect(found).toContain('src/app/[lang]/talents/page.tsx');
  });

  it('marks every Suspense fallback and keeps it off navigations, except the ones left out on purpose', () => {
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

  it('has no loading.tsx: Next would show it on every navigation (#618)', () => {
    expect(sourceFiles('src/app').filter((path) => path.endsWith('/loading.tsx'))).toEqual([]);
  });

  it('gives no PageSuspense a key: a filter would then start a new wait (#618)', () => {
    const keyed: string[] = [];
    let used = 0;
    for (const path of files) {
      visit(parse(path), (node) => {
        if (!(ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))) return;
        const { tagName, attributes } = openingOf(node);
        if (tagName.getText() !== 'PageSuspense') return;
        used += 1;
        if (attributes.properties.some((it) => it.name?.getText() === 'key')) keyed.push(path);
      });
    }
    expect(used).toBeGreaterThan(5);
    expect(keyed).toEqual([]);
  });

  it('catches a fallback without the mark, or one a navigation would show', () => {
    const file = ts.createSourceFile(
      'probe.tsx',
      `function Skeleton() { return <div aria-busy="true" />; }
       function Marked() { return <div {...loadingPlaceholder} />; }
       function HalfMarked({ wide }) {
         if (wide) return <div {...loadingPlaceholder} />;
         return <div className="h-4" />;
       }
       function Mapped({ none }) {
         if (none) return null;
         const items = [1].map(() => { return <div />; });
         return <div {...loadingPlaceholder}>{items}</div>;
       }
       const a = <Suspense fallback={<OnlyInServerHtml><div className="h-4" /></OnlyInServerHtml>} />;
       const b = <Suspense fallback={<OnlyInServerHtml><Skeleton /></OnlyInServerHtml>} />;
       const c = <Suspense fallback={<OnlyInServerHtml><Marked /></OnlyInServerHtml>} />;
       const d = <Suspense fallback={<OnlyInServerHtml><div data-loading-placeholder="" /></OnlyInServerHtml>} />;
       const e = <Suspense fallback={placeholder} />;
       const f = <Suspense fallback={<OnlyInServerHtml><HalfMarked /></OnlyInServerHtml>} />;
       const g = <Suspense fallback={<OnlyInServerHtml><Mapped /></OnlyInServerHtml>} />;
       const h = <Suspense fallback={<Marked />} />;
       const i = <Suspense fallback={<div {...loadingPlaceholder} />} />;
       const j = <Suspense fallback={<OnlyInServerHtml><Skeleton {...loadingPlaceholder} /></OnlyInServerHtml>} />;`,
      ts.ScriptTarget.Latest,
      true,
    );
    expect(boundariesOf(file).map((boundary) => boundary.marked)).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
  });
});
