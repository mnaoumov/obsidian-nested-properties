/**
 * @file
 *
 * Reads and rewrites one top-level `key: value` line of a note's frontmatter, for the `Edit property line` command.
 *
 * Only that one line is ever rewritten, so the rest of the block - comments and hand formatting included - stays
 * byte for byte. Every rewrite is checked by parsing the whole rewritten block: the edited key must read back as
 * the value the user typed, and every other key must read back unchanged, or nothing is written.
 */

import { parseYaml } from 'obsidian';

/**
 * The parameters for {@link buildPropertyLineEdit}.
 */
export interface BuildPropertyLineEditParams {
  /**
   * The key the user entered.
   */
  readonly newKey: string;

  /**
   * The value the user entered.
   */
  readonly newValueText: string;

  /**
   * The line being edited, as {@link readPropertyLine} read it.
   */
  readonly propertyLine: EditablePropertyLine;

  /**
   * The Obsidian property type assigned to the new key (`number`, `checkbox`, `date`, `datetime`, `text`...), or
   * `null` when none is assigned.
   */
  readonly typeName: null | string;
}

/**
 * A top-level frontmatter line whose value fits on one line and can be edited as text.
 */
export interface EditablePropertyLine {
  /**
   * Whatever follows the value on the line: trailing whitespace and a `# comment`, kept as written.
   */
  readonly comment: string;

  /**
   * The frontmatter block's lines, from the line after the opening `---` up to, not including, the closing one.
   */
  readonly frontmatterLines: readonly string[];

  /**
   * The key, as YAML reads it.
   */
  readonly key: string;

  /**
   * The key as written on the line, quotes included.
   */
  readonly keyText: string;

  readonly kind: 'editable';

  /**
   * The line's text.
   */
  readonly line: string;

  /**
   * The zero-based line number in the document.
   */
  readonly lineIndex: number;

  /**
   * The whitespace between the colon and the value, as written.
   */
  readonly separator: string;

  /**
   * Whether the value is a flow list, `[a, b]`, edited in its flow form.
   */
  readonly shape: 'flowList' | 'scalar';

  /**
   * The value, as YAML reads it.
   */
  readonly value: unknown;

  /**
   * The value as written on the line, quotes included, comment excluded.
   */
  readonly valueRaw: string;

  /**
   * The text the value field starts with: a string's text without its quotes, a flow list as written.
   */
  readonly valueText: string;
}

/**
 * The lines of a document, as an `Editor` exposes them.
 */
export interface LineSource {
  /**
   * Gets the text of one line.
   *
   * @param line - The zero-based line number.
   * @returns The line's text, without its line break.
   */
  readonly getLine: (line: number) => string;

  /**
   * Gets the number of lines.
   *
   * @returns The number of lines.
   */
  readonly lineCount: () => number;
}

/**
 * A line {@link readPropertyLine} found.
 */
export type PropertyLine = EditablePropertyLine | UnsupportedPropertyLine;

/**
 * An edit that cannot be written.
 */
export interface PropertyLineEditError {
  /**
   * Why nothing is written, for a notice.
   */
  readonly error: string;

  readonly kind: 'error';
}

/**
 * The result of {@link buildPropertyLineEdit}.
 */
export type PropertyLineEditResult = PropertyLineEditError | PropertyLineEditUnchanged | PropertyLineEditWrite;

/**
 * An edit that changed nothing.
 */
export interface PropertyLineEditUnchanged {
  readonly kind: 'unchanged';
}

/**
 * An edit to write.
 */
export interface PropertyLineEditWrite {
  readonly kind: 'write';

  /**
   * The new text of the line.
   */
  readonly line: string;
}

/**
 * A top-level frontmatter line whose value does not fit on one line: a block list, a nested map, a block scalar or
 * a value that runs over several lines.
 */
export interface UnsupportedPropertyLine {
  /**
   * The key, as written on the line.
   */
  readonly key: string;

  readonly kind: 'unsupported';
}

interface FormattedValue {
  readonly kind: 'formatted';
  readonly value: unknown;
  readonly valueYaml: string;
}

interface RoundTripCheckParams {
  readonly expectedValue: unknown;
  readonly newBlock: Record<string, unknown>;
  readonly newKey: string;
  readonly oldBlock: Record<string, unknown>;
  readonly oldKey: string;
}

interface SplitKeyLine {
  readonly keyText: string;
}

const FRONTMATTER_DELIMITER = '---';
const FRONTMATTER_END_DELIMITERS = new Set(['...', FRONTMATTER_DELIMITER]);
const DATE_REGEXP = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_REGEXP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/**
 * Characters that cannot start a plain (unquoted) YAML scalar, or that change what it means.
 */
const UNSAFE_PLAIN_START_CHARS = new Set([',', '!', '\'', '"', '[', ']', '{', '}', '@', '*', '&', '#', '%', '`', '>', '|']);

/**
 * Builds the rewritten line for an edited key and value, and checks it.
 *
 * @param params - The parameters.
 * @returns The new line, `unchanged` when nothing was changed, or why nothing can be written.
 */
export function buildPropertyLineEdit(params: BuildPropertyLineEditParams): PropertyLineEditResult {
  const { newValueText, propertyLine, typeName } = params;
  const newKey = params.newKey.trim();

  if (!newKey) {
    return { error: 'The key cannot be empty.', kind: 'error' };
  }

  const isKeyChanged = newKey !== propertyLine.key;
  const isValueChanged = newValueText !== propertyLine.valueText;
  if (!isKeyChanged && !isValueChanged) {
    return { kind: 'unchanged' };
  }

  const oldBlock = parseYamlMapping(propertyLine.frontmatterLines.join('\n'));
  if (!oldBlock) {
    return { error: 'The frontmatter is not valid YAML, so it cannot be edited safely.', kind: 'error' };
  }

  if (isKeyChanged) {
    const collision = findKeyCollision(Object.keys(oldBlock), propertyLine.key, newKey);
    if (collision !== null) {
      return { error: `The property "${collision}" already exists in this note.`, kind: 'error' };
    }
  }

  const keyText = isKeyChanged ? formatKey(newKey) : propertyLine.keyText;

  let valueYaml: string;
  let expectedValue: unknown;
  if (isValueChanged) {
    const formatted = formatValue(newValueText, propertyLine, typeName);
    if (formatted.kind === 'error') {
      return { error: formatted.error, kind: 'error' };
    }

    valueYaml = formatted.valueYaml;
    expectedValue = formatted.value;
  } else {
    valueYaml = propertyLine.valueRaw;
    expectedValue = propertyLine.value;
  }

  const separator = propertyLine.separator || ' ';
  const line = valueYaml ? `${keyText}:${separator}${valueYaml}${propertyLine.comment}` : `${keyText}:${propertyLine.comment}`;

  const lineOffset = propertyLine.lineIndex - 1;
  const newLines = [...propertyLine.frontmatterLines];
  newLines[lineOffset] = line;
  const newBlock = parseYamlMapping(newLines.join('\n'));
  return newBlock && isRoundTripExact({ expectedValue, newBlock, newKey, oldBlock, oldKey: propertyLine.key }) ? { kind: 'write', line } : { error: 'YAML would not read the edited line back as typed, so nothing was written.', kind: 'error' };
}

/**
 * Finds the frontmatter block: the lines between an opening `---` on the first line and the closing `---` (or `...`).
 *
 * @param lineSource - The document's lines.
 * @returns The zero-based line number of the closing delimiter, or `null` when the document has no closed
 * frontmatter block.
 */
export function findFrontmatterEndLine(lineSource: LineSource): null | number {
  const lineCount = lineSource.lineCount();
  if (lineCount === 0 || lineSource.getLine(0).trimEnd() !== FRONTMATTER_DELIMITER) {
    return null;
  }

  for (let line = 1; line < lineCount; line++) {
    if (FRONTMATTER_END_DELIMITERS.has(lineSource.getLine(line).trimEnd())) {
      return line;
    }
  }

  return null;
}

/**
 * Formats a key for a YAML mapping, quoting it only when a plain key would read differently.
 *
 * @param key - The key.
 * @returns The key as YAML text.
 */
export function formatKey(key: string): string {
  if (isPlainCandidate(key) && !key.includes(':')) {
    const parsed = parseYamlMapping(`${key}: 0`);
    const parsedKeys = parsed ? Object.keys(parsed) : [];
    if (parsedKeys.length === 1 && parsedKeys[0] === key) {
      return key;
    }
  }

  return JSON.stringify(key);
}

/**
 * Formats a string as a YAML scalar, quoting it only when a plain scalar would read as something else.
 *
 * @param text - The string.
 * @returns The string as YAML text.
 */
export function formatString(text: string): string {
  return isPlainCandidate(text) && !text.includes('[[') && parseScalar(text) === text ? text : JSON.stringify(text);
}

/**
 * Parses YAML that must be a mapping.
 *
 * @param yaml - The YAML text.
 * @returns The mapping, or `null` when the text is not valid YAML or is not a mapping.
 */
export function parseYamlMapping(yaml: string): null | Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = parseYaml(yaml);
  } catch {
    return null;
  }

  return typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) ? null : (parsed as Record<string, unknown>);
}

/**
 * Reads the top-level frontmatter property on a given line.
 *
 * @param lineSource - The document's lines.
 * @param lineIndex - The zero-based line number, usually the caret's.
 * @returns The property, or `null` when the line is not a top-level `key: value` line inside the frontmatter.
 */
export function readPropertyLine(lineSource: LineSource, lineIndex: number): null | PropertyLine {
  const endLine = findFrontmatterEndLine(lineSource);
  if (endLine === null || lineIndex < 1 || lineIndex >= endLine) {
    return null;
  }

  const frontmatterLines: string[] = [];
  for (let line = 1; line < endLine; line++) {
    frontmatterLines.push(lineSource.getLine(line));
  }

  const line = lineSource.getLine(lineIndex);
  const split = splitKeyLine(line);
  if (!split) {
    return null;
  }

  const parsedLine = parseYamlMapping(line);
  if (!parsedLine) {
    return null;
  }

  const parsedKeys = Object.keys(parsedLine);
  const [key] = parsedKeys;
  if (parsedKeys.length !== 1 || key === undefined) {
    return null;
  }

  const nextLine = frontmatterLines[lineIndex];
  const hasContinuation = nextLine !== undefined && /^(?:\s+\S|-(?:\s|$))/.test(nextLine);
  const rest = line.slice(split.keyText.length + 1);
  const valueStart = rest.length - rest.trimStart().length;
  const separator = rest.slice(0, valueStart);
  const valuePart = rest.slice(valueStart);
  const value = parsedLine[key];

  if (hasContinuation || valuePart.startsWith('|') || valuePart.startsWith('>')) {
    return { key, kind: 'unsupported' };
  }

  if (typeof value === 'string' && value.includes('\n')) {
    return { key, kind: 'unsupported' };
  }

  const isArray = Array.isArray(value);
  if (!isArray && typeof value === 'object' && value !== null) {
    return { key, kind: 'unsupported' };
  }

  const valueRaw = findValueRaw(valuePart, value);
  const comment = valuePart.slice(valueRaw.length);

  return {
    comment,
    frontmatterLines,
    key,
    keyText: split.keyText,
    kind: 'editable',
    line,
    lineIndex,
    separator,
    shape: isArray ? 'flowList' : 'scalar',
    value,
    valueRaw,
    valueText: getValueText(value, valueRaw, isArray)
  };
}

function findKeyCollision(keys: readonly string[], oldKey: string, newKey: string): null | string {
  const otherKeys = keys.filter((key) => key !== oldKey);
  const exact = otherKeys.find((key) => key === newKey);
  if (exact !== undefined) {
    return exact;
  }

  const lowerNewKey = newKey.toLowerCase();
  return otherKeys.find((key) => key.toLowerCase() === lowerNewKey) ?? null;
}

/**
 * Splits the value from a trailing comment: the shortest prefix that YAML reads as the same value, before a `#`
 * that follows whitespace.
 *
 * @param valuePart - Everything after the separator.
 * @param value - The value, as YAML read the whole line.
 * @returns The value as written, without the comment or trailing whitespace.
 */
function findValueRaw(valuePart: string, value: unknown): string {
  const expected = JSON.stringify(value);
  for (const match of valuePart.matchAll(/\s#/g)) {
    const candidate = valuePart.slice(0, match.index).trimEnd();
    const parsed = parseYamlMapping(`k: ${candidate}`);
    if (parsed && JSON.stringify(parsed['k']) === expected) {
      return candidate;
    }
  }

  return valuePart.startsWith('#') ? '' : valuePart.trimEnd();
}

function formatValue(
  text: string,
  propertyLine: EditablePropertyLine,
  typeName: null | string
): FormattedValue | PropertyLineEditError {
  const trimmedText = text.trim();

  if (!trimmedText) {
    return propertyLine.value === '' ? { kind: 'formatted', value: '', valueYaml: '""' } : { kind: 'formatted', value: null, valueYaml: '' };
  }

  if (propertyLine.shape === 'flowList' && trimmedText.startsWith('[')) {
    const parsed = parseScalar(trimmedText);
    return Array.isArray(parsed) ? { kind: 'formatted', value: parsed, valueYaml: trimmedText } : { error: 'The value is not a valid list. Write it as [a, b].', kind: 'error' };
  }

  switch (typeName) {
    case 'checkbox': {
      const lowerText = trimmedText.toLowerCase();
      return lowerText === 'true' || lowerText === 'false' ? { kind: 'formatted', value: lowerText === 'true', valueYaml: lowerText } : { error: 'The property is a checkbox, so its value must be true or false.', kind: 'error' };
    }
    case 'date': {
      return DATE_REGEXP.test(trimmedText) ? { kind: 'formatted', value: trimmedText, valueYaml: formatString(trimmedText) } : { error: 'The property is a date, so its value must be written as YYYY-MM-DD.', kind: 'error' };
    }
    case 'datetime': {
      return DATETIME_REGEXP.test(trimmedText) ? { kind: 'formatted', value: trimmedText, valueYaml: formatString(trimmedText) } : { error: 'The property is a date and time, so its value must be written as YYYY-MM-DDTHH:mm.', kind: 'error' };
    }
    case 'number': {
      const parsedNumber = Number(trimmedText);
      if (!Number.isFinite(parsedNumber)) {
        return { error: 'The property is a number, so its value must be a number.', kind: 'error' };
      }

      return { kind: 'formatted', value: parsedNumber, valueYaml: parseScalar(trimmedText) === parsedNumber ? trimmedText : String(parsedNumber) };
    }
    default: {
      break;
    }
  }

  // With no assigned type, a number or a boolean stays one when the new text still reads as one. An assigned
  // Text type (or any other) means a string.
  const oldValueType = typeof propertyLine.value;
  if (typeName === null && (oldValueType === 'number' || oldValueType === 'boolean')) {
    const parsed = parseScalar(trimmedText);
    if (typeof parsed === oldValueType) {
      return { kind: 'formatted', value: parsed, valueYaml: trimmedText };
    }
  }

  return { kind: 'formatted', value: text, valueYaml: formatString(text) };
}

function getValueText(value: unknown, valueRaw: string, isArray: boolean): string {
  if (isArray) {
    return valueRaw;
  }

  if (typeof value === 'string') {
    return value;
  }

  if (value === null) {
    return '';
  }

  return valueRaw;
}

/**
 * Whether a text can be tried as a plain (unquoted) scalar or key at all, before the round trip decides.
 *
 * @param text - The text.
 * @returns Whether to try it unquoted.
 */
function isPlainCandidate(text: string): boolean {
  if (text === '' || text !== text.trim()) {
    return false;
  }

  const firstChar = text.charAt(0);
  return !(UNSAFE_PLAIN_START_CHARS.has(firstChar) || /^[-?:](?:\s|$)/.test(text)) && !text.includes(': ') && !text.includes(' #') && !text.endsWith(':');
}

function isRoundTripExact(params: RoundTripCheckParams): boolean {
  const { expectedValue, newBlock, newKey, oldBlock, oldKey } = params;
  // The block as it must read after the edit: the same keys in the same order, with only the edited one replaced.
  const expectedEntries = Object.entries(oldBlock).map(([key, value]) => key === oldKey ? [newKey, expectedValue] : [key, value]);
  return JSON.stringify(expectedEntries) === JSON.stringify(Object.entries(newBlock));
}

function parseScalar(text: string): unknown {
  const parsed = parseYamlMapping(`k: ${text}`);
  return parsed ? parsed['k'] : undefined;
}

/**
 * Splits a line into its key text and the rest, at the first colon followed by whitespace or the end of the line.
 *
 * @param line - The line.
 * @returns The key as written, or `null` when the line is not a top-level `key: value` line.
 */
function splitKeyLine(line: string): null | SplitKeyLine {
  if (!line || /^[\s#-]/.test(line)) {
    return null;
  }

  const quotedMatch = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?=\s*:(?:\s|$))/.exec(line);
  if (quotedMatch) {
    const afterQuote = line.slice(quotedMatch[0].length);
    const colonIndex = afterQuote.indexOf(':');
    return { keyText: quotedMatch[0] + afterQuote.slice(0, colonIndex) };
  }

  const colonMatch = /:(?:\s|$)/.exec(line);
  return colonMatch ? { keyText: line.slice(0, colonMatch.index) } : null;
}
