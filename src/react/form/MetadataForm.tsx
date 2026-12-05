import { useEffect, useMemo, useRef } from "react";
import { Alert, AlertDescription, LocaleProvider, MadeWith, Skeleton } from "@kanzo-tech/ui";
import type { MetadataFormController } from "../hooks/useMetadataForm.js";
import { FormContext, type FormContextValue, type FormLayout, type GridLayout } from "./context.js";
import { NodeForm } from "./NodeForm.js";
import { defaultWidgets } from "../widgets/defaultWidgets.js";
import type { AssistUi } from "../assistUi.js";
import { resolveWidget, type WidgetRegistry } from "../widgets/widgets.js";
import { allFields, type FormModel } from "../../form/FormModel.js";
import type { DiagnosticSink } from "../../form/buildFormModel.js";
import { Editors } from "../../form/vocab/shacl-ui.js";
import { fill } from "../../i18n/strings.js";

export interface MetadataFormProps {
  /** A controller from `useMetadataForm`. */
  form: MetadataFormController;
  /** Widget overrides, merged over the defaults. */
  widgets?: WidgetRegistry;
  /** The UI for `form.assist` — `assistUi` from `@kanzo-tech/metadata-form/ai`. Without it the
   *  form draws plain inputs and never calls the assistance. */
  assistUi?: AssistUi;
  /** How the root property groups are arranged. Defaults to `sequential`. */
  layout?: FormLayout;
  /** Column layout within each group (and per-field spans). */
  grid?: GridLayout;
  className?: string;
  /** The "Made with ♥ at Kanzo" line under the form. On by default; `false` for a
   *  host that carries its own attribution. */
  attribution?: boolean;
  /** Told of every field whose editor this registry does not implement, as a
   *  `no-widget` diagnostic: SHACL-UI requires the renderer to report it, and the
   *  field is drawn with the registry's application default instead. Fields no
   *  widget matched at all are reported by `useMetadataForm`'s `onDiagnostic`. */
  onDiagnostic?: DiagnosticSink;
}

/**
 * The form component. Renders a controller as the editable form UI.
 *
 *   const form = useMetadataForm({ shapes, data });
 *   <MetadataForm form={form} />
 *
 * Requires the Tailwind entries in README (`@kanzo-tech/metadata-form/tailwind.css`), and the theme attributes on `<html>` —
 * `KanzoThemeProvider` puts them there. Not a wrapper element: Ark's overlays
 * portal to `document.body`, outside anything this component could wrap, and
 * density sets the root font-size the whole `rem` scale resolves against.
 */
export function MetadataForm({ form, widgets, assistUi, layout, grid, className, attribution = true, onDiagnostic }: MetadataFormProps) {
  const registry = useMemo<WidgetRegistry>(
    () => ({ ...defaultWidgets, ...widgets }),
    [widgets],
  );

  // Once per field and editor, not once per render: the model is rebuilt on edit.
  const told = useRef(new Set<string>());
  useEffect(() => {
    if (!onDiagnostic || !form.model) return;
    for (const field of unimplemented(form.model, registry)) {
      const key = `${field.id}|${field.editorId}`;
      if (told.current.has(key)) continue;
      told.current.add(key);
      onDiagnostic({
        level: "info",
        code: "no-widget",
        message: `The widget ${field.editorId} is not implemented by this form; the application default is shown.`,
        detail: field.path.value,
      });
    }
  }, [form.model, registry, onDiagnostic]);

  const ctx = useMemo<FormContextValue | null>(() => {
    if (!form.ready || !form.graph || !form.model) return null;
    return {
      graph: form.graph,
      model: form.model,
      widgets: registry,
      locale: form.locale,
      languages: form.languages,
      strings: form.strings,
      resolveMessage: form.resolveMessage,
      errors: form.errors,
      report: form.report,
      assist: form.assist,
      assistUi,
      layout,
      grid,
      revealAll: form.revealAll,
      revealTarget: form._revealTarget,
    };
  }, [form.ready, form.graph, form.model, registry, form.locale, form.languages, form.strings, form.resolveMessage, form.errors, form.report, form.assist, assistUi, layout, grid, form.revealAll, form._revealTarget]);

  if (form.error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{fill(form.strings.chrome.loadFailed, { error: form.error.message })}</AlertDescription>
      </Alert>
    );
  }
  if (!ctx) {
    return (
      <div aria-busy="true" aria-label={form.strings.chrome.loading} className="flex flex-col gap-4" role="status">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <LocaleProvider locale={form.locale}>
      <FormContext.Provider value={ctx}>
        <form className={className} onSubmit={(e) => e.preventDefault()}>
          <NodeForm model={ctx.model} root />
          {/* A watermark, not a footer: the quietest ink there is, under the last
              field, so it is there on every form and in the way of none. */}
          {attribution && (
            <MadeWith
              className="mt-6 flex justify-center opacity-64"
              href="https://kanzo.tech"
              infix={form.strings.chrome.madeAt}
              loveLabel={form.strings.chrome.love}
              prefix={form.strings.chrome.madeWith}
            >
              Kanzo
            </MadeWith>
          )}
        </form>
      </FormContext.Provider>
    </LocaleProvider>
  );
}

/** Fields with an editor the registry cannot draw (nested sub-forms are drawn by
 *  the form itself, not by a widget), across every nested sub-form. */
function unimplemented(model: FormModel, registry: WidgetRegistry) {
  const out: ReturnType<typeof allFields> = [];
  const visit = (m: FormModel) => {
    for (const field of allFields(m)) {
      const nested = field.editorId === Editors.Details || field.editorId === Editors.BlankNode || !!field.nodeShape;
      if (!nested && field.editorId !== undefined && !resolveWidget(field, registry).matched) out.push(field);
      for (const slot of field.values) if (slot.nested) visit(slot.nested);
    }
  };
  visit(model);
  return out;
}
