import type { ComponentType, ReactElement, ReactNode } from "react";
import { INTEGRAL, NUMERIC } from "../../form/termBinding.js";
import type { FieldModel } from "../../form/FormModel.js";
import type { WidgetOption } from "../../assist.js";

/**
 * The presentation contract. Widgets are *dumb*: they render an input for a
 * primitive value and never touch RDF. All term ⇄ primitive conversion lives in
 * one binding (`form/termBinding`), so a theme is just a set of widgets — no
 * duplication.
 *
 * A registry is keyed by the property's **SHACL-UI editor IRI**, which rudof
 * resolves for every property. There is no intermediate widget taxonomy: both
 * ends of the mapping are vocabularies someone else maintains — `shui:` on one
 * side, the component library's own names on the other — and a third invented in
 * between could only lose information. It did: `InstancesSelectEditor`,
 * `AutoCompleteEditor` and `SubClassEditor` are three different controls, and
 * `TextFieldWithLangEditor` and `TextAreaWithLangEditor` differ by exactly the
 * thing a user notices.
 *
 * Keying on the IRI also makes the registry open: a profile with a custom
 * `shui:editor` is a new entry, not a new case in a union in core.
 */

export interface WidgetProps {
  /** Primitive value: the literal/IRI string, or "true"/"false" for booleans. */
  value: string | null;
  /** Commit a value. `language` applies to `lang` (rdf:langString) fields. */
  onChange: (value: string | null, language?: string) => void;
  options?: WidgetOption[];
  /** Current language tag (for `lang` fields). */
  language?: string;
  /** Allowed language tags (sh:languageIn) — constrains a `lang` field's picker. */
  languageIn?: string[];
  /** Async suggestion loader for `reference` fields (from `assist.search`). */
  loadOptions?: (query: string, signal?: AbortSignal) => Promise<WidgetOption[]>;
  /** Wraps the control in model assistance. Present only when the form has an
   *  `assistUi` and the widget declares `assist`; see {@link AssistWrap}. */
  assist?: AssistWrap;
  /** The sh:class IRI for `reference` fields. */
  classIri?: string;
  /** True when the field must hold a value (`sh:minCount` ≥ 1). Presentational
   *  only — a widget may pick a different control (a switch has no "unset"). The
   *  *state* props a widget would otherwise thread — invalid, disabled — are NOT
   *  here: `Field` owns them and Ark propagates them by context to every input
   *  under it, so the accessible fact and the visible one cannot drift apart. */
  required?: boolean;
  /** Numeric step ("1" for integers, "any" otherwise). */
  step?: string;
  /** `sh:minInclusive` / `sh:maxInclusive` — the bounds a number input can hold. */
  min?: number;
  max?: number;
  /** `sh:minExclusive` / `sh:maxExclusive`. Carried, not rendered: every numeric
   *  control here takes inclusive bounds, and there is no epsilon that is right for
   *  both `xsd:integer` and `xsd:double`. The engine still rejects on commit. */
  minExclusive?: number;
  maxExclusive?: number;
  minLength?: number;
  maxLength?: number;
  /** The raw `sh:pattern` — an **unanchored XPath regex**, which is not what the
   *  HTML `pattern` attribute means (that one is implicitly `^(?:…)$`). Passed for a
   *  widget that wants to show it as a hint; do not hand it to an input. See
   *  {@link flags}, which the attribute cannot express at all. */
  pattern?: string;
  /** `sh:flags` for {@link pattern}. */
  flags?: string;
  /** `sh:minCount` / `sh:maxCount`, and whether the field holds more than one value. */
  minCount?: number;
  maxCount?: number;
  repeatable?: boolean;
  /** `sh:defaultValue` as a primitive — a widget may use it to decide whether an
   *  empty field is genuinely unanswered (a boolean's third state) or just off. */
  defaultValue?: string | null;
  placeholder?: string;
  /** The field's label, for a control its own `<label>` cannot name — the segmented
   *  date-and-time input is several editable parts, not one input. */
  label?: string;
}

export type Widget = (props: WidgetProps) => ReactNode;

/**
 * The contract for a widget that renders **all** of a repeatable field's values as
 * ONE control — a tags input, a multi-select — instead of N single-value rows in a
 * `FieldArray`.
 *
 * Selection is by **cardinality**, not by a new editor IRI: `sh:maxCount 1` and no
 * max are the same editor asked for a different number of answers, and inventing
 * `shui:MultiEnumSelectEditor` would put a fact SHACL already states into a second
 * vocabulary that could drift from it. An explicit `shui:editor` still wins in
 * {@link resolveWidget}, so overriding one field remains one registry entry.
 *
 * The values are primitives in the same binding as {@link WidgetProps.value}; the
 * commit is a whole-list replace, which is what a control that owns the list can
 * honestly report.
 */
export interface MultiWidgetProps {
  /** Every current value, in the order the graph projected them. */
  values: string[];
  /** Replace the whole list. Diffed against the graph, one change notification. */
  onChange: (values: string[]) => void;
  options?: WidgetOption[];
  loadOptions?: (query: string, signal?: AbortSignal) => Promise<WidgetOption[]>;
  classIri?: string;
  minCount?: number;
  maxCount?: number;
  placeholder?: string;
  /** See {@link WidgetProps.assist}; here around the one list control. */
  assist?: AssistWrap;
}

export type MultiWidget = (props: MultiWidgetProps) => ReactNode;

/**
 * Model assistance around a control, already bound to its field. A widget wraps
 * the control it draws and hands over the value it shows and how a proposal is
 * taken — a single value is the draft, so a pick commits like typing does:
 *
 *   <p.assist value={draft} onValueChange={change}><Textarea … /></p.assist>
 */
export type AssistWrap = ComponentType<{
  value: string | string[];
  onValueChange: (value: string | string[]) => void;
  children: ReactElement;
}>;

/** A registry entry: a bare render function, or a render function paired with the
 * assistance it supports and, optionally, the one-control form of the same editor
 * for a repeatable field. */
export interface WidgetDef {
  render: Widget;
  /** Renders every value of a repeatable field as one control. Used only when the
   *  field actually is repeatable; the single-value `render` stays the answer for
   *  `sh:maxCount 1`. */
  multi?: MultiWidget;
  /** Free text the model can help write — declared by the widget, so a custom
   *  widget opts in or out without any central list. */
  assist?: boolean;
}
export type WidgetEntry = Widget | WidgetDef;
/** Editor IRI → widget. Keys are `shui:` editor IRIs (see {@link Editors}). */
export type WidgetRegistry = Readonly<Record<string, WidgetEntry>>;

/** Resolve a registry entry to its render function. */
export function widgetRender(entry: WidgetEntry): Widget {
  return typeof entry === "function" ? entry : entry.render;
}
/** Whether a registry entry takes model assistance (never for a bare function). */
export function widgetAssist(entry: WidgetEntry): boolean {
  return typeof entry === "function" ? false : entry.assist === true;
}
/** The entry's one-control form for a repeatable field, if it declares one. */
export function widgetMulti(entry: WidgetEntry): MultiWidget | undefined {
  return typeof entry === "function" ? undefined : entry.multi;
}

/**
 * The registry key of the application's own control for a field no SHACL-UI widget
 * matched. SHACL-UI "deliberately does not define a fallback widget" and leaves the
 * case to the application; the default registry puts a plain text field here, and a
 * consumer replaces it through `widgets`.
 */
export const UNMATCHED = "urn:metadata-form:unmatched";

/**
 * The widget for a field, as SHACL-UI selects one: of the widgets the score function
 * returned, the highest-scoring one this registry implements — a renderer "MUST NOT
 * select … a widget that it does not implement". An editor the profile declared is
 * used only if implemented. When no implemented widget is left, or two different
 * ones share the highest score, `matched` is false and the entry is the
 * application's {@link UNMATCHED} control; the caller reports the field.
 */
export function resolveWidget(
  field: FieldModel,
  registry: WidgetRegistry,
): { entry: WidgetEntry | undefined; matched: boolean } {
  const unmatched = { entry: registry[UNMATCHED], matched: false };
  if (field.editorId === undefined) return unmatched;
  if (registry[field.editorId]) return { entry: registry[field.editorId], matched: true };
  if (field.editorSource === "declared") return unmatched;
  const implemented = (field.editors ?? []).filter((e) => registry[e.editor]);
  if (implemented.length === 0) return unmatched;
  const top = implemented[0].score;
  const best = new Set(implemented.filter((e) => e.score === top).map((e) => e.editor));
  if (best.size !== 1) return unmatched;
  return { entry: registry[implemented[0].editor], matched: true };
}

export function stepFor(field: FieldModel): string | undefined {
  const dt = field.constraints.datatype;
  if (!dt || !NUMERIC.has(dt)) return undefined;
  return INTEGRAL.has(dt) ? "1" : "any";
}

export function optionsFor(field: FieldModel): WidgetOption[] | undefined {
  const opts = field.constraints.options;
  if (!opts) return undefined;
  return opts.map((o) => ({ value: o.value.value, label: o.label ?? o.value.value }));
}
