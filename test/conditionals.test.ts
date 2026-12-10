import { describe, it, expect } from "vitest";
import { namedNode } from "@/form/factory.js";
import { buildFormModel } from "@/form/buildFormModel.js";
import { allFields } from "@/form/FormModel.js";
import { Editors } from "@/form/vocab/shacl-ui.js";
import type { NodeShapeIR, PropertyShapeIR, ShapeModel } from "@/form/ShapeIR.js";

/**
 * Pure (no-wasm) test of conditional rendering in `buildFormModel`: the fields of
 * a shape whose `sh:targetWhere` selects the focus appear only when the projection
 * reports the focus selected. A where target has no "else": a node it does not
 * select is simply not a target. Locks the TS gate independently of the rudof
 * conformance evaluation (mirrored via `satisfied`).
 */

const EX = "http://example.org/";

function prop(pathIri: string, opts: Partial<PropertyShapeIR> = {}): PropertyShapeIR {
  return {
    path: { kind: "predicate", iri: pathIri },
    pathKey: pathIri,
    cardinality: {},
    value: {},
    logical: {},
    presentation: { names: [{ value: pathIri.split(/[#/]/).pop()!, language: "" }], descriptions: [], editor: Editors.TextField, editorSource: "scored" },
    components: [],
    ...opts,
  };
}

const CONDITION_ID = "_:restrictedCondition";

const shape: NodeShapeIR = {
  id: `${EX}DatasetShape`,
  targetClasses: [`${EX}Dataset`],
  instanceClass: `${EX}Dataset`,
  properties: [prop(`${EX}accessRights`)],
  conditionals: [
    {
      conditionId: CONDITION_ID,
      thenId: `${EX}RestrictedDatasetShape`,
      then: [prop(`${EX}accessJustification`, { cardinality: { min: 1 } })],
    },
  ],
};

const shapes: ShapeModel = {
  nodeShapes: new Map([[shape.id, shape]]),
  groups: new Map(),
  byTargetClass: new Map([[`${EX}Dataset`, shape.id]]),
};

const focus = namedNode(`${EX}d1`);

function pathsOf(satisfied: Map<string, Set<string>>): string[] {
  const model = buildFormModel({ shapes, focusNode: focus, shape, satisfied });
  return allFields(model).map((f) => f.path.value);
}

describe("conditional rendering (buildFormModel)", () => {
  it("shows the then field (required) when the condition is satisfied", () => {
    const satisfied = new Map([[focus.value, new Set([CONDITION_ID])]]);
    const model = buildFormModel({ shapes, focusNode: focus, shape, satisfied });
    const paths = allFields(model).map((f) => f.path.value);
    expect(paths).toContain(`${EX}accessJustification`);

    const justification = allFields(model).find((f) => f.path.value === `${EX}accessJustification`)!;
    expect(justification.required).toBe(true);
    expect(justification.guard).toEqual({ conditionId: CONDITION_ID });
  });

  it("hides the field when the focus is not selected", () => {
    expect(pathsOf(new Map([[focus.value, new Set()]]))).not.toContain(`${EX}accessJustification`);
  });

  it("hides the field when the projection says nothing about the focus", () => {
    expect(pathsOf(new Map())).not.toContain(`${EX}accessJustification`);
  });

  it("always keeps the base properties regardless of the condition", () => {
    for (const satisfied of [new Map([[focus.value, new Set([CONDITION_ID])]]), new Map()]) {
      expect(pathsOf(satisfied as Map<string, Set<string>>)).toContain(`${EX}accessRights`);
    }
  });
});
