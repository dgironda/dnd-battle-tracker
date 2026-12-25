/**
 * Reads the monsters out of an MPMB add-on script without running it. The
 * script is parsed, and only what's written out plainly in a `CreatureList`
 * entry is taken: words, numbers and lists of them. Anything the script would
 * have to work out is left out, so nothing in somebody's file ever runs here.
 */
import { parse, type Expression, type Node, type Pattern, type SpreadElement } from 'acorn';

/** An entry as the script has it, field by field. */
export type Creature = Record<string, unknown>;

type Reader = (node: never) => unknown;

/** What an object literal says. No prototype, so a field can't be anything but a field. */
function objectOf(node: Extract<Expression, { type: 'ObjectExpression' }>): Creature {
  const out: Creature = Object.create(null) as Creature;
  for (const p of node.properties) {
    if (p.type !== 'Property' || p.computed) continue;
    const key = nameOf(p.key);
    if (key !== undefined) out[key] = valueOf(p.value);
  }
  return out;
}

/** Text written in pieces, or added numbers; nothing when a piece can't be read. */
function sumOf(node: Extract<Expression, { type: 'BinaryExpression' }>): unknown {
  if (node.operator !== '+') return undefined;
  const left = valueOf(node.left);
  const right = valueOf(node.right);
  const plain = (v: unknown) => typeof v === 'string' || typeof v === 'number';
  return plain(left) && plain(right) ? (left as string) + (right as string) : undefined;
}

/** `toUni("bold words")` and the like only dress up their words, and `[…].join("\n")` is lines. No other call is read. */
function calledOf(node: Extract<Expression, { type: 'CallExpression' }>): unknown {
  const { callee } = node;
  if (callee.type === 'Identifier') return valueOf(node.arguments[0]);
  if (callee.type !== 'MemberExpression' || nameOf(callee.property) !== 'join') return undefined;
  const lines = valueOf(callee.object);
  return Array.isArray(lines) ? lines.join(String(valueOf(node.arguments[0]) ?? ', ')) : undefined;
}

const READERS: Record<string, Reader> = {
  Literal: (n: Extract<Expression, { type: 'Literal' }>) => (n.regex ? undefined : n.value),
  TemplateLiteral: (n: Extract<Expression, { type: 'TemplateLiteral' }>) =>
    n.expressions.length ? undefined : n.quasis[0].value.cooked,
  UnaryExpression: (n: Extract<Expression, { type: 'UnaryExpression' }>) => {
    const value = valueOf(n.argument);
    return n.operator === '-' && typeof value === 'number' ? -value : undefined;
  },
  ArrayExpression: (n: Extract<Expression, { type: 'ArrayExpression' }>) => n.elements.map((e) => valueOf(e)),
  ObjectExpression: objectOf as Reader,
  BinaryExpression: sumOf as Reader,
  // `typePF ? "short for print" : "in full"`: the fuller words come second.
  ConditionalExpression: (n: Extract<Expression, { type: 'ConditionalExpression' }>) => valueOf(n.alternate),
  CallExpression: calledOf as Reader,
};

function valueOf(node: Expression | Pattern | SpreadElement | Node | null | undefined): unknown {
  return node ? READERS[node.type]?.(node as never) : undefined;
}

function nameOf(node: Node): string | undefined {
  if (node.type === 'Identifier') return (node as Extract<Expression, { type: 'Identifier' }>).name;
  const value = valueOf(node);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}

const LIST = /^(Base_)?CreatureList$/;
const isObject = (v: unknown): v is Creature => !!v && typeof v === 'object' && !Array.isArray(v);

/** What `left = right` puts in the list: one monster, a whole list of them, or nothing. */
function assigned(left: Node, right: Node | null | undefined): Creature[] {
  if (left.type === 'Identifier' && LIST.test(nameOf(left) ?? '')) {
    const list = valueOf(right);
    return isObject(list) ? Object.values(list).filter(isObject) : [];
  }
  if (left.type !== 'MemberExpression') return [];
  const { object } = left as Extract<Expression, { type: 'MemberExpression' }>;
  const one = object.type === 'Identifier' && LIST.test(object.name) ? valueOf(right) : null;
  return isObject(one) ? [one] : [];
}

/** Every monster the script lists, in its order. Throws when it isn't a script at all. */
export function creaturesIn(source: string): Creature[] {
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowHashBang: true });
  return body.flatMap((line) => {
    if (line.type === 'VariableDeclaration') return line.declarations.flatMap((d) => assigned(d.id, d.init));
    if (line.type !== 'ExpressionStatement' || line.expression.type !== 'AssignmentExpression') return [];
    return assigned(line.expression.left, line.expression.right);
  });
}

/** The parts of the package that these files are, by file: each starts at a comment line naming it. */
export function partsOf(source: string, files: ReadonlySet<string>): Map<string, string> {
  const pieces = source.split(/^\/\/ ((?:pub|ua)_.+\.js)\r?$/m);
  return new Map(pieces.flatMap((piece, i) => (i % 2 && files.has(piece) ? [[piece, pieces[i + 1]] as const] : [])));
}
