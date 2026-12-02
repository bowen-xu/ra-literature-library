/** Canonical NAL query collection decisions migrated from native/nal_query.rs.
 * The SDK owns the recursive wire types and their structural codecs. */
import {ContentSerde, savePlanDecodeContent, savePlanEncode, storedRowDecode} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/nal-query.js';
import type {Condition, Content, Definition, GroupCondition, Pattern, PrepareOutcome, ProjectionOutcome, Rejection, SavePlan, StoredRow} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/nal-query.js';
import {rustTrim, utf8Length} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';

export type NalRejectionKind = Rejection['kind'];
const rejected = (kind: NalRejectionKind): {readonly status: 'rejected'; readonly reason: Rejection} => ({status: 'rejected', reason: {kind}});
const isGroup = (value: Condition): value is GroupCondition => 'children' in value;

function validPattern(value: Pattern, depth: number, budget: {value: number}): boolean {
  if (depth > 12 || budget.value === 0) return false; budget.value--;
  switch (value.kind) {
    case 'concept': case 'paper': return validIdentity(value.id);
    case 'variable': return validIdentity(value.name);
    case 'product': case 'conjunction': case 'disjunction': return value.terms.length >= 2 && value.terms.length <= 16 && value.terms.every(term => validPattern(term, depth + 1, budget));
    case 'statement': return validPattern(value.subject, depth + 1, budget) && validPattern(value.predicate, depth + 1, budget);
  }
}
function validIdentity(value: string): boolean {return rustTrim(value) !== '' && utf8Length(value) <= 800;}
function variables(value: Pattern, names: Set<string>): void {
  if (value.kind === 'variable') names.add(value.name);
  else if ('terms' in value) value.terms.forEach(term => {variables(term, names);});
  else if (value.kind === 'statement') {variables(value.subject, names); variables(value.predicate, names);}
}
function validCondition(value: Condition, depth: number, budget: {value: number}): boolean {
  if (depth > 12 || budget.value === 0) return false; budget.value--;
  if (isGroup(value)) return value.children.length >= 1 && value.children.length <= 16 && value.children.every(child => validCondition(child, depth + 1, budget));
  return validPattern(value.subject, 0, budget) && validPattern(value.predicate, 0, budget);
}
function leaves(value: Condition): number {return isGroup(value) ? value.children.reduce((sum, child) => sum + leaves(child), 0) : 1;}
function leafCount(definition: Definition): number {return definition.conditions.reduce((sum, condition) => sum + leaves(condition), 0);}
function conditionVariables(value: Condition, names: Set<string>): void {
  if (isGroup(value)) value.children.forEach(child => {conditionVariables(child, names);});
  else {variables(value.subject, names); variables(value.predicate, names);}
}

export function validateNalQueryContent(value: Content): NalRejectionKind | null {
  const {definitions} = value, ids = new Set<string>(), budget = {value: 16_000};
  if (definitions.length > 100 || ContentSerde.encode(value).byteLength > 32 * 1024 * 1024) return 'tooLarge';
  for (const definition of definitions) {
    if (rustTrim(definition.id) === '' || utf8Length(definition.id) > 800 || ids.has(definition.id) || rustTrim(definition.name) === '' || [...definition.name].length > 200
      || definition.conditions.length < 1 || definition.conditions.length > 16 || !definition.conditions.every(condition => validCondition(condition, 0, budget)) || leafCount(definition) > 16) return 'invalidDefinition';
    ids.add(definition.id);
  }
  for (const definition of definitions) {
    const seen = new Set<string>(), names = new Set<string>(); let count = 0, current: Definition | undefined = definition;
    while (current !== undefined) {
      current.conditions.forEach(condition => {conditionVariables(condition, names);}); count += leafCount(current);
      if (seen.has(current.id) || seen.size >= 16 || count > 16) return 'invalidHierarchy'; seen.add(current.id);
      const parentId: string | null = current.parentId; if (parentId === null) break;
      current = definitions.find(item => item.id === parentId); if (current === undefined) return 'missingParent';
    }
    const outputs = definition.outputVariables;
    if (outputs !== null && (new Set(outputs).size !== outputs.length || outputs.some(name => !names.has(name)))) return 'invalidOutputVariables';
  }
  return null;
}

export function rejectionMessage(reason: NalRejectionKind): string {return ({tooLarge: '查询缓存过大', invalidDefinition: '查询集合格式无效', invalidHierarchy: '查询目录存在循环或超过 16 个条件', missingParent: '上级查询已不存在', invalidOutputVariables: '输出变量无效，请从语句中选择', invalidStructure: '关系数据结构无效'} as const)[reason];}

/** Compute only validated bindings; the caller owns CAS and commit. */
export function prepareNalQuerySave(bindings: SavePlan): PrepareOutcome {
  let content: Content; try {content = savePlanDecodeContent(bindings);} catch {return rejected('invalidStructure');}
  const reason = validateNalQueryContent(content); if (reason !== null) return rejected(reason);
  return {status: 'planned', plan: savePlanEncode(content)};
}

/** Structural readback applies no save-time rules and returns the raw row. */
export function projectNalQueryRow(row: StoredRow): ProjectionOutcome {
  try {storedRowDecode(row);} catch {return rejected('invalidStructure');}
  return {status: 'success', row};
}
