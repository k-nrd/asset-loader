# Asset loader

Start loading a level while the player is still on the menu. If they press Play before the download finishes, `load` waits for the work already in progress. If the level is ready, it returns the cached result.

The loader is a single TypeScript file with no dependencies. You supply the function that reads and decodes an asset, so the same loader works for images, audio buffers, or level data.

## Use it

Copy [src/asset-loader.ts](src/asset-loader.ts) into your project, or install it from GitHub with Bun:

```sh
bun add @k-nrd/asset-loader@github:k-nrd/asset-loader
```

This browser example caches decoded images. The caller decides when to start the download and when the image has to be ready.

```ts
import { createAssetLoader } from '@k-nrd/asset-loader'

const images = createAssetLoader(
  async (url: string, signal) => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    return createImageBitmap(await response.blob())
  },
  { retryMs: 5_000, release: (image) => image.close() },
)

// While the menu is open:
images.prefetch(['/forest.webp'])

// When the player presses Play:
async function enterForest(ctx: CanvasRenderingContext2D) {
  const forest = await images.load('/forest.webp')
  ctx.drawImage(forest, 0, 0)
}
```

## Lifetime and failures

- `prefetch(keys)` starts missing reads in the background. A failed prefetch doesn't interrupt the current scene.
- `load(key)` returns a promise for the decoded value. Concurrent callers share one read per key. Use `peek(key)` in a render loop to get the value synchronously, or `undefined` if it isn't ready.
- `retryMs` sets how long a failed read stays cached. The default is `0`, so the next request can try again immediately. A Retry button can call `load(key, true)` to bypass the delay.
- `dispose()` ends the loader's lifetime. It aborts pending reads and calls `release` for cached values and any that finish decoding after disposal. Pass the signal to `fetch` so it can cancel the download.

Keep one loader per scene if its assets can be released together. If several scenes share a texture, keep its loader alive until the last scene is done with it.

Run the tests with `bun test`.
