import { describe, it, expect } from "vitest";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { MetadataForm } from "@/react/form/MetadataForm.js";
import { useMetadataForm } from "@/react/hooks/useMetadataForm.js";
import type { Diagnostic } from "@/form/buildFormModel.js";
import { allFields, type FieldModel } from "@/form/FormModel.js";
import { Editors } from "@/form/vocab/shacl-ui.js";
import { resolveWidget, UNMATCHED, type WidgetRegistry } from "@/react/widgets/widgets.js";
import { defaultWidgets } from "@/react/widgets/defaultWidgets.js";

/**
 * SHACL-UI "deliberately does not define a fallback widget": when no widget
 * matches, the renderer "MUST report this to the application", and it "MUST NOT
 * select … a widget that it does not implement". These pin both halves: the
 * engine's no-match and the registry's not-implemented are reported, and what is
 * drawn instead is the application's own control, which a consumer can replace.
 */

const EX = "http://example.org/";
const shapes = `
  @prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <${EX}> .
  @prefix shui: <http://www.w3.org/ns/shacl-ui/> . @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
  ex:S a sh:NodeShape ; sh:targetClass ex:Thing ;
    sh:property [ sh:path ex:title ; sh:name "Title" ; sh:datatype xsd:string ; sh:maxCount 1 ] ;
    sh:property [ sh:path ex:anything ; sh:name "Anything" ; sh:maxCount 1 ] ;
    sh:property [ sh:path ex:body ; sh:name "Body" ; sh:datatype xsd:string ; sh:maxCount 1 ;
                  shui:editor shui:RichTextEditor ] .
`;

const field = (over: Partial<FieldModel>): FieldModel => ({ editorSource: "scored", ...over }) as FieldModel;
const W = () => null;

describe("choosing a widget (resolveWidget)", () => {
  const registry: WidgetRegistry = { [Editors.TextField]: W, [Editors.TextArea]: W, [UNMATCHED]: W };

  it("uses the engine's editor when the registry implements it", () => {
    expect(resolveWidget(field({ editorId: Editors.TextField }), registry).matched).toBe(true);
  });

  it("takes the highest-scoring implemented widget when the best one is not implemented", () => {
    const f = field({
      editorId: Editors.RichText,
      editors: [{ editor: Editors.RichText, score: 20 }, { editor: Editors.TextArea, score: 15 }, { editor: Editors.TextField, score: 10 }],
    });
    expect(resolveWidget(f, registry)).toEqual({ entry: registry[Editors.TextArea], matched: true });
  });

  it("does not choose between two implemented widgets with the same score", () => {
    const f = field({
      editorId: Editors.RichText,
      editors: [{ editor: Editors.RichText, score: 20 }, { editor: Editors.TextArea, score: 10 }, { editor: Editors.TextField, score: 10 }],
    });
    expect(resolveWidget(f, registry)).toEqual({ entry: registry[UNMATCHED], matched: false });
  });

  it("does not replace a declared editor it does not implement", () => {
    const f = field({ editorId: Editors.RichText, editorSource: "declared", editors: [{ editor: Editors.TextField, score: 10 }] });
    expect(resolveWidget(f, registry).matched).toBe(false);
  });

  it("gives the application default when nothing matched", () => {
    expect(resolveWidget(field({ editorId: undefined }), registry)).toEqual({ entry: registry[UNMATCHED], matched: false });
  });

  it("the default registry has an application default", () => {
    expect(UNMATCHED in defaultWidgets).toBe(true);
  });
});

describe("reporting a field no widget matched", () => {
  it("is reported when the score function returned nothing", async () => {
    const diagnostics: Diagnostic[] = [];
    const { result } = renderHook(() => useMetadataForm({ shapes, onDiagnostic: (d) => diagnostics.push(d) }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const anything = allFields(result.current.model!).find((f) => f.path.value === `${EX}anything`)!;
    expect(anything.editorId).toBeUndefined();
    expect(diagnostics.filter((d) => d.code === "no-widget").map((d) => d.detail)).toContain(`${EX}anything`);
  });

  it("reports a widget the registry does not implement, and a consumer can replace the default", async () => {
    const reported: Diagnostic[] = [];
    const Mine = () => <span>application control</span>;
    function Form() {
      const form = useMetadataForm({ shapes });
      return <MetadataForm form={form} widgets={{ [UNMATCHED]: Mine }} onDiagnostic={(d) => reported.push(d)} />;
    }
    render(<Form />);
    // Two fields use the application's control: "Anything" (nothing matched) and
    // "Body" (rich text is not implemented, and it was declared).
    await waitFor(() => expect(screen.getAllByText("application control")).toHaveLength(2));
    await waitFor(() => expect(reported.map((d) => d.detail)).toEqual([`${EX}body`]));
    expect(reported[0].code).toBe("no-widget");
  });
});
