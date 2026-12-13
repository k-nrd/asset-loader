type Asset<Value> =
  | { kind: 'pending'; promise: Promise<Value> }
  | { kind: 'ready'; value: Value }
  | { kind: 'failed'; error: Error; retryAt: number }

/**
 * One cache per resource owner. Inject the whole async read/decode operation.
 * Prefetch is speculative; await load at the use boundary to surface failures.
 */
export function createAssetLoader<Key, Value>(
  read: (key: Key, signal: AbortSignal) => Promise<Value>,
  {
    retryMs = 0,
    release,
  }: { retryMs?: number; release?: (value: Value) => void } = {},
) {
  const cache = new Map<Key, Asset<Value>>()
  const controller = new AbortController()
  const { signal } = controller

  function peek(key: Key) {
    const asset = cache.get(key)
    return asset?.kind === 'ready' ? asset.value : undefined
  }

  async function load(key: Key, retry = false) {
    signal.throwIfAborted()
    const asset = cache.get(key)
    if (asset?.kind === 'ready') return asset.value
    if (asset?.kind === 'pending') return await asset.promise
    if (asset && !retry && Date.now() < asset.retryAt) throw asset.error

    const promise = read(key, signal)
      .then((value) => {
        // Decoders may finish even when the underlying request was cancelled.
        if (signal.aborted) {
          release?.(value)
          signal.throwIfAborted()
        }
        cache.set(key, { kind: 'ready', value })
        return value
      })
      .catch((error: unknown) => {
        if (!signal.aborted && retryMs > 0)
          cache.set(key, {
            kind: 'failed',
            error: error instanceof Error ? error : new Error(String(error)),
            retryAt: Date.now() + retryMs,
          })
        else cache.delete(key)
        throw error
      })
    cache.set(key, { kind: 'pending', promise })
    return await promise
  }

  function prefetch(keys: readonly Key[]) {
    if (signal.aborted) return
    for (const key of keys) {
      const asset = cache.get(key)
      if (!asset || (asset.kind === 'failed' && Date.now() >= asset.retryAt))
        void load(key).catch(() => {})
    }
  }

  function dispose() {
    if (signal.aborted) return
    controller.abort()
    if (release)
      for (const asset of cache.values())
        if (asset.kind === 'ready') release(asset.value)
    cache.clear()
  }

  return { peek, load, prefetch, dispose }
}
