/** A photo at its own size and at halves of it, so that a far view is drawn from fewer pixels. */
export interface PhotoImage {
  levels: ImageBitmap[];
}

const loading = new Map<string, Promise<PhotoImage>>();

/** Load a photo once, with its halves down to an eighth. */
export function loadPhoto(url: string): Promise<PhotoImage> {
  const known = loading.get(url);
  if (known) return known;
  const made = (async () => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`The photo did not load: ${answer.status}`);
    const levels = [await createImageBitmap(await answer.blob())];
    for (let i = 0; i < 3; i++) {
      const { width, height } = levels[i];
      levels.push(
        await createImageBitmap(levels[i], {
          resizeWidth: Math.round(width / 2),
          resizeHeight: Math.round(height / 2),
          resizeQuality: "high",
        }),
      );
    }
    return { levels };
  })();
  loading.set(url, made);
  return made;
}

/** The smallest level that still holds a pixel for every pixel of the screen at zoom `k`. */
export function levelFor(image: PhotoImage, k: number): ImageBitmap {
  const full = image.levels[0].width;
  return image.levels.findLast((b) => b.width >= full * k) ?? image.levels[0];
}
