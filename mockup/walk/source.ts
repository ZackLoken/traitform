import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";

/** The texts that stand in the application's own source, so that one no page came to is held to the same names. */

/** A text and where it stands. */
export type Shown = [text: string, where: string];

const SRC = join(import.meta.dirname, "..", "src");
/** The attributes of an element that a person reads or hears. */
const HEARD = /^(aria-label|placeholder|title|data-tip|data-why|name|label|note|hint|tip|main|what|face|empty|words|why|says)$/;
/** The functions whose words are names of states, kinds, commands or classes, which show by way of others. */
const KEYED = /^(st|when|many|say|pull|ref|once|is|useHand|querySelector|querySelectorAll|closest|getElementById|getContext|includes|startsWith|endsWith|indexOf|split|join|replace|match|get|has|set|add|setAttribute|addEventListener|matches|localeCompare|toLocaleString|createElement|ofThing|whyOf|test|behind|toggle|open|pane|ask|asks|Error)$/;
/** What an element's own text can be: words, and no class, color, path or key of the page. */
const isText = (x: string): boolean => /[A-Za-z]{2}/.test(x) && (/^[^a-z]*[A-Z]/.test(x) || /[a-z] [a-z]/.test(x) || / /.test(x.trim())) && !/^[A-Z][\w ]*\/[a-z_ ]+$/i.test(x) && !/[;=<>]|\w\(|^[#.[@/]|\dpx|var\(|^[MLCZ] ?[\d{]|^\w+:\w|\bsvg\b|\[data-|^use strict$|^(Arrow|Enter|Escape|Page)(Up|Down|Left|Right)?$/.test(x);

/** Whether a string literal of the source is read or heard by a person. */
function shows(node: ts.Node): boolean {
  for (let x: ts.Node = node; x.parent; x = x.parent) {
    const at = x.parent;
    if (ts.isImportDeclaration(at) || ts.isExportDeclaration(at) || ts.isLiteralTypeNode(at) || ts.isCaseClause(at) || ts.isExternalModuleReference(at) || (ts.isElementAccessExpression(at) && at.argumentExpression === x)) return false;
    if (ts.isPropertyAssignment(at) && at.name === x) return false;
    if (ts.isPropertyAssignment(at) && /^(id|key|className)$/.test(at.name.getText())) return false;
    if (ts.isNewExpression(at) && at.expression.getText() === "Error") return false;
    if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.EqualsToken && /\.font$/.test(at.left.getText())) return false;
    if (ts.isParameter(at) && /^className$/.test(at.name.getText())) return false;
    if (ts.isBindingElement(at) && /^className$/.test(at.name.getText())) return false;
    if (ts.isCallExpression(at) && at.expression.getText() === "act" && at.arguments.indexOf(x as ts.Expression) >= 3) return false;
    if (ts.isVariableDeclaration(at) && /^(cls|className)$/.test(at.name.getText())) return false;
    if (ts.isBinaryExpression(at) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.InKeyword].includes(at.operatorToken.kind)) return false;
    if (ts.isJsxAttribute(at)) return HEARD.test(at.name.getText());
    if (ts.isCallExpression(at) && at.expression !== x) { const f = ts.isPropertyAccessExpression(at.expression) ? at.expression.name.text : at.expression.getText(); if (KEYED.test(f) && x === node) return false; }
    if (ts.isJsxExpression(at) && !ts.isJsxAttribute(at.parent)) return true;
    if (ts.isStatement(at) || ts.isArrowFunction(at)) break;
  }
  return true;
}

/** The words a type of the source allows, which are keys and no texts. */
function keysOf(tree: ts.Node, into: Set<string>): void {
  if (ts.isLiteralTypeNode(tree) && ts.isStringLiteral(tree.literal)) into.add(tree.literal.text);
  ts.forEachChild(tree, (x) => keysOf(x, into));
}

/** Every text of the source, a value in it as {n}, with its file. */
export function sourceTexts(): Shown[] {
  const out = new Map<string, string>();
  const keys = new Set<string>();
  for (const name of readdirSync(SRC, { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(name) || /\.d\.ts$/.test(name)) continue;
    const file = join(SRC, name);
    const where = relative(SRC, file).replaceAll("\\", "/");
    const put = (x: string) => { const text = x.replace(/\s+/g, " ").trim(); if (isText(text) && !out.has(text)) out.set(text, where); };
    const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    keysOf(tree, keys);
    const walk = (node: ts.Node): void => {
      if (ts.isJsxText(node)) put(node.text);
      else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && shows(node)) put(node.text);
      else if (ts.isTemplateExpression(node) && shows(node)) put(node.head.text + node.templateSpans.map((x) => `{n}${x.literal.text}`).join(""));
      ts.forEachChild(node, walk);
    };
    walk(tree);
  }
  return [...out].filter(([x]) => !keys.has(x));
}
