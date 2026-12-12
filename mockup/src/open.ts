import { type Kind, type Ref, ref } from "./content/types";
import { nameOf, setOf, shapeAt } from "./links";
import { bringIn, leave, look, openPhoto, select, stepBack, useStore } from "./store";
import { frame } from "./window";

/** Put a photo on the canvas, and its tab in front. */
function showPhoto(id: string): void {
  openPhoto(id);
  const { content } = useStore.getState();
  frame().openDoc("photo", nameOf(content, ref("photo", id)), { kind: "photo" });
}

/** How a kind of thing is shown, for those Details alone does not show. */
const SHOW: Partial<Record<Kind, (id: string) => void>> = {
  photo: showPhoto,
  shape: (id) => {
    const found = shapeAt(useStore.getState().content, id);
    if (!found) return;
    showPhoto(found.photo.id);
    if (found.shape.set) bringIn(found.shape.set, false);
    select(id);
  },
  set: (id) => {
    const { content, photoId } = useStore.getState();
    const photos = setOf(content, id)?.photos ?? [];
    const on = photos.find((p) => p === photoId) ?? photos[0];
    if (on) showPhoto(on);
    bringIn(id);
  },
  run: (id) => {
    const { content } = useStore.getState();
    frame().openDoc(`run/${id}`, nameOf(content, ref("run", id)), { kind: "run", run: id });
  },
  file: (id) => {
    const file = useStore.getState().content.files.find((f) => f.id === id);
    if (file?.table) frame().openDoc(`file/${id}`, file.name, { kind: "file", file: id }, true);
    else frame().openPane("details");
  },
};

/** Open a thing by its name: on the canvas, as a tab, or in Details for one that has no view of
 *  its own. Details is about it from then on. */
export function openThing({ kind, id }: Ref): void {
  leave();
  const show = SHOW[kind];
  if (show) show(id);
  else frame().openPane("details");
  look(ref(kind, id));
}

/** Go back to what was looked at before, as it was left. */
export function goBack(): void {
  const to = stepBack();
  if (!to) return;
  const { content, photoId } = useStore.getState();
  if (to.kind === "run" || to.kind === "file") SHOW[to.kind]?.(to.id);
  else if (photoId)
    frame().openDoc("photo", nameOf(content, ref("photo", photoId)), { kind: "photo" });
}
