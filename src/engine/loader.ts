import type { RudofModule, RudofSession, ShapeModelJson } from "./abi.js";

type Wasm = typeof import("@kanzo-tech/rudof-wasm");
type Shapes = Wasm["Shapes"]["prototype"];
type FormSession = InstanceType<Wasm["FormSession"]>;

/**
 * Loads the `@kanzo-tech/rudof-wasm` module (instantiating the wasm once) and adapts it to
 * the {@link RudofModule} ABI. Pass {@link loadRudof} as the `RudofLoader` to
 * {@link RudofEngine}. The wasm is loaded lazily via dynamic import so importing
 * `@kanzo-tech/metadata-form` never pulls it until a form actually mounts.
 *
 * The wasm is the generic `rudof_wasm` binding (rudof fork); its `validate()`
 * runs the real SHACL validator in wasm and is authoritative.
 */
let moduleOnce: Promise<typeof import("@kanzo-tech/rudof-wasm")> | undefined;

async function instantiate(): Promise<typeof import("@kanzo-tech/rudof-wasm")> {
  const m = await import(/* @vite-ignore */ "@kanzo-tech/rudof-wasm");
  await m.default();
  return m;
}

export async function loadRudof(): Promise<RudofModule> {
  // Memoize only on SUCCESS. A transient failure (wasm fetch/instantiate) must
  // not poison the loader forever: caching a rejected promise would leave every
  // future mount permanently broken with no way to recover but a full reload.
  if (!moduleOnce) {
    const attempt = instantiate();
    moduleOnce = attempt;
    attempt.catch(() => {
      if (moduleOnce === attempt) moduleOnce = undefined; // allow a retry next call
    });
  }

  return rudofModule(await moduleOnce);
}

/** The {@link RudofModule} over an instantiated `@kanzo-tech/rudof-wasm`. */
export function rudofModule(wasm: Wasm): RudofModule {
  return { newSession: () => new Session(wasm) };
}

/**
 * The {@link RudofSession} over rudof-wasm's two objects: `Shapes`, the parsed
 * shapes graph, and `FormSession`, a data graph under one. A `FormSession` keeps
 * the messages its shapes had when it was made, so a message document loaded
 * later makes a new one, holding the same triples (blank nodes keep their labels,
 * because the terms are copied, not re-parsed).
 */
class Session implements RudofSession {
  private shapes: Shapes;
  private form: FormSession;

  constructor(private readonly wasm: Wasm) {
    this.shapes = wasm.Shapes.parse("");
    this.form = new wasm.FormSession(this.shapes);
  }

  loadShapes(text: string, mediaType: string, base?: string): ShapeModelJson {
    const shapes = this.wasm.Shapes.parse(text, { mediaType, base });
    this.shapes.free();
    this.shapes = shapes;
    this.renew();
    return shapes.model() as unknown as ShapeModelJson;
  }

  loadMessages(text: string, mediaType?: string): void {
    this.shapes.loadMessages(text, mediaType);
    this.renew();
  }

  /** A `FormSession` under the current shapes, holding the old one's triples. */
  private renew(): void {
    const quads = this.form.quads(null, null, null);
    this.form.free();
    this.form = new this.wasm.FormSession(this.shapes);
    for (const q of quads) this.form.add(q.subject, q.predicate, q.object);
  }

  loadData(text: string, mediaType: string, base?: string): void { this.form.loadData(text, mediaType, base); }
  newData(): void { this.form.newData(); }
  add: RudofSession["add"] = (s, p, o) => this.form.add(s as never, p as never, o as never);
  remove: RudofSession["remove"] = (s, p, o) => this.form.remove(s as never, p as never, o as never);
  quads: RudofSession["quads"] = (s, p, o) => this.form.quads(s as never, p as never, o as never) as never;
  serialize(mediaType: string): string { return this.form.serialize(mediaType); }
  serializeFocus: RudofSession["serializeFocus"] = (focus, mediaType) => this.form.serializeFocus(focus as never, mediaType);
  projectForm: RudofSession["projectForm"] = (focus, shapeId) => this.form.projectForm(focus as never, shapeId) as never;
  validate: RudofSession["validate"] = (shapeId) => this.form.validate(shapeId) as never;
  validateFocus: RudofSession["validateFocus"] = (focus, shapeId) => this.form.validateFocus(focus as never, shapeId) as never;

  free(): void {
    this.form.free();
    this.shapes.free();
  }
}
