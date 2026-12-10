import type { NamedNode, Term } from "@rdfjs/types";
import type { FieldWrite, PathReadOnlyCode } from "./writePath.js";
import type { EditorScore, EditorSource } from "./ShapeIR.js";

/**
 * Schema-agnostic representation of a form. Produced by `buildFormModel` from the
 * shape IR and consumed by the React layer, the validation-display layer and the
 * serializer — none of which know SHACL.
 */

/** Editor identifiers are plain strings (SHACL-UI editor IRIs). */
export type EditorId = string;

/**
 * Every reason a field shows its values and takes no input.
 *
 * A field needs two answers before it can accept a value: *where* the statement
 * goes, which is the path's business ({@link PathReadOnlyCode}), and *what term*
 * to write, which is the value constraints'. Either can be unanswerable, and the
 * codes stay one union because the field, and the person looking at it, do not
 * care which half failed — only that it did, and why.
 */
export type ReadOnlyCode =
  | PathReadOnlyCode
  /** Several property shapes state this path and contradict each other, so no
   *  term conforms to all of them — `sh:datatype` on one and `sh:nodeKind sh:IRI`
   *  on another, two disjoint enumerations, a `sh:minCount` above a
   *  `sh:maxCount`. The profile permits no value here, and a box whose every
   *  entry is invalid is worse than none. */
  | "unsatisfiable-conjunction";

/** A read-only field's explanation, carried on the field so the UI can show it
 *  instead of a dead input with no account of itself. */
export interface ReadOnlyReason {
  code: ReadOnlyCode;
  /** What the reason is about, as the engine writes it — the path (`(a/b)`, `^p`)
   *  for a path reason. For a surface that wants to name it. */
  detail?: string;
}

/** A choosable option for enum-like editors (sh:in, instances of a class). */
export interface FieldOption {
  value: Term;
  label?: string;
}

/** Validation-relevant facets surfaced from the schema for client hints. */
export interface FieldConstraints {
  datatype?: string;
  /** sh:nodeKind value IRI, when present. */
  nodeKind?: string;
  /** sh:class target, for IRI-valued reference fields. */
  classIri?: string;
  pattern?: string;
  flags?: string;
  minLength?: number;
  maxLength?: number;
  minInclusive?: number;
  maxInclusive?: number;
  minExclusive?: number;
  maxExclusive?: number;
  /** Fixed allowed values (sh:in) or instance choices. */
  options?: FieldOption[];
  /** Default value to seed an empty slot (sh:defaultValue). */
  defaultValue?: Term;
  /** sh:hasValue — value that must be present. */
  hasValue?: Term;
  /** Only one literal per language allowed (sh:uniqueLang). */
  uniqueLang?: boolean;
  /** Allowed language tags (sh:languageIn) — constrains a `lang` field's picker. */
  languageIn?: string[];
}

/** A single value occurrence of a field. */
export interface ValueSlot {
  /** Stable id for React keys and patch targeting. */
  id: string;
  /** Current value, or null for an empty (not yet filled) slot. */
  value: Term | null;
  /** Nested sub-form, present when this slot edits a node shape. */
  nested?: FormModel;
}

export interface FieldModel {
  /** Stable id unique within the form: `${focusNode}|${path}`. */
  id: string;
  /**
   * The property path this field is about, as a term carrying the engine's
   * canonical path key: the predicate IRI for a predicate path, and the SPARQL-ish
   * surface form for the rest (`^p`, `(a|b)`, `(a/b)`). It is an **identity**, not
   * necessarily a legal IRI — one key for the field, its projected values and its
   * validation results, so `id === fieldKey(focusNode, path)` always holds.
   * What a value is actually *written* as is {@link write}, not this.
   */
  path: NamedNode;
  /** Whether the path is a plain predicate or one of the six composed kinds. */
  pathKind: "predicate" | "complex";
  label: string;
  /** The tag of {@link label}, when the profile wrote it only in languages the
   *  reader did not ask for — for the `lang` attribute of the element that shows
   *  it. Absent for text in a requested language, and for untagged text. */
  labelLang?: string;
  description?: string;
  /** As {@link labelLang}, for {@link description}. */
  descriptionLang?: string;
  /** The SHACL-UI editor for this field. Absent when no widget matched (nothing
   *  scored, or the shapes on its path disagree on a declared editor): SHACL-UI
   *  defines no fallback widget, so the form reports the field (`no-widget`) and
   *  the application decides how to show it. */
  editorId?: EditorId;
  /** Where {@link editorId} comes from: an editor the profile `declared`, or the
   *  best one the SHACL-UI score function `scored`. Absent with it. */
  editorSource?: EditorSource;
  /** Every result of the score function for the field's shape, best first. */
  editors?: EditorScore[];
  required: boolean;
  repeatable: boolean;
  minCount: number;
  maxCount?: number;
  order: number;
  groupId: string;
  constraints: FieldConstraints;
  /**
   * How a value of this field is asserted in the graph — the write half of the
   * path, which a shape language only defines for reading. Present exactly when
   * the field is editable; `readOnly` and {@link readOnlyReason} are its absence
   * seen from the other side.
   */
  write?: FieldWrite;
  /** Read-only field: shown disabled, no add/remove. Always accompanied by
   *  {@link readOnlyReason}, so no field is ever dead without an account. */
  readOnly?: boolean;
  /** Why the field takes no input — a stable code the UI turns into a sentence in
   *  the reader's language (`strings.readOnly`) next to the disabled control. */
  readOnlyReason?: ReadOnlyReason;
  /** Present when this field comes from a shape that applies through
   *  `sh:targetWhere` (see `ConditionalIR`). It is only in the model while the
   *  focus conforms to the condition, so it needs no per-render gate; carried for
   *  validation routing and inspection. */
  guard?: { conditionId: string };
  /** Shape reference for nested node shapes (sh:node), if any. */
  nodeShape?: NamedNode | null;
  /** rdf:type to stamp on freshly created nested resources, if known. */
  nestedTypeIri?: string;
  /** Current value slots projected from the data graph. */
  values: ValueSlot[];
}

export interface GroupModel {
  id: string;
  label?: string;
  /** As {@link FieldModel.labelLang}, for {@link label}. */
  labelLang?: string;
  order: number;
  fields: FieldModel[];
}

export interface FormModel {
  /** Subject being edited. */
  focusNode: Term;
  /** The node shape that produced this (sub)form. */
  shape: Term;
  groups: GroupModel[];
}

/** Flatten all fields across groups, in render order. */
export function allFields(model: FormModel): FieldModel[] {
  return model.groups.flatMap((g) => g.fields);
}
