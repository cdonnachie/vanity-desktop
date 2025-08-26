export { }

declare global {
  interface Window {
    vanityDesktop?: {
      isAvailable: boolean;
      listCoins: () => Promise<Array<{ code: string; name: string; prefix: string }>>;
      listDevices: () => Promise<Array<{ id: number; name: string; devStr?: string }>>;
      start: (payload: { pattern: string; caseSensitive: boolean; compressed?: boolean; deviceId?: number; devStr?: string; extraArgs?: string[]; coin?: string }) => Promise<{ jobId: string }>;
      stop: (jobId: string) => Promise<{ ok: boolean }>;
      onProgress: (cb: (e: { jobId: string; rateKps?: number; total?: number; prob?: number; eta50s?: number }) => void) => void;
      onFound: (cb: (e: { jobId: string; address: string; wif: string }) => void) => void;
      onError: (cb: (e: { jobId: string; message: string }) => void) => void;
    }
  }
}
