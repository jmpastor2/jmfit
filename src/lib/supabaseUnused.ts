/**
 * Stand-ins for the two parts of supabase-js this app never uses: live channels and file storage.
 * The library creates both clients whether they are wanted or not, so their code (120 kB) was
 * downloaded and parsed on every launch. `vite.config.ts` points their packages here. The day the
 * app needs one, take its alias away.
 */
const unused = (what: string) => (): never => {
  throw new Error(`${what} is left out of this build (see vite.config.ts)`)
}

export class RealtimeClient {
  channel = unused('Supabase Realtime')
  /** The library passes every new session on to the live channels: there are none to tell. */
  setAuth(): Promise<void> {
    return Promise.resolve()
  }
  getChannels(): never[] {
    return []
  }
  removeChannel(): Promise<'ok'> {
    return Promise.resolve('ok')
  }
  removeAllChannels(): Promise<'ok'[]> {
    return Promise.resolve([])
  }
}

export class StorageClient {
  from = unused('Supabase Storage')
}

export class StorageApiError extends Error {}
