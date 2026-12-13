import { expect, test } from 'bun:test'
import { createAssetLoader } from './asset-loader.ts'

test('a demand joins speculative work and can retry a failed read during backoff', async () => {
  let reads = 0
  const loader = createAssetLoader(
    async (name: string) => {
      reads++
      if (reads === 1) throw new Error('Offline')
      return await Promise.resolve(name)
    },
    { retryMs: 10_000 },
  )
  loader.prefetch(['scene'])
  expect(await loader.load('scene').catch(String)).toBe('Error: Offline')
  loader.prefetch(['scene'])
  expect(await loader.load('scene').catch(String)).toBe('Error: Offline')
  expect(reads).toBe(1)
  expect(await loader.load('scene', true)).toBe('scene')
  expect(loader.peek('scene')).toBe('scene')
  expect(reads).toBe(2)
})

test('disposal aborts reads and releases both cached and late decoded assets once', async () => {
  const late = Promise.withResolvers<string>()
  const released: string[] = []
  let request: AbortSignal | undefined
  const loader = createAssetLoader(
    async (key: string, signal) => {
      request = signal
      return key === 'ready' ? key : await late.promise
    },
    {
      release(value) {
        released.push(value)
      },
    },
  )
  await loader.load('ready')
  const loading = loader.load('late')
  loader.dispose()
  loader.dispose()
  expect(request?.aborted).toBeTrue()
  late.resolve('late')
  expect(await loading.catch(String)).toStartWith('AbortError')
  expect(released).toEqual(['ready', 'late'])
  expect(loader.peek('late')).toBeUndefined()
})
