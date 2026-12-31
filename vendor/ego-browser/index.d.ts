/** The parts of the SDK that AceDeck calls. The browser part is read from `globalThis.ego` when the module loads. */
export type EgoTaskSpace = Record<string, unknown> & { spaceId: number; name: string; page(label: string): EgoPage; finish: unknown; newPage: unknown };
export type EgoPage = Record<string, unknown> & { label: string; click: unknown; snapshot: unknown };
export function createTaskSpace(name: string): Promise<EgoTaskSpace>;
export function useTaskSpace(name: string): Promise<EgoTaskSpace>;
export function listTaskSpaces(): Promise<unknown[]>;
export function finalizeRoundStatus(): Promise<void>;
export function flushSink(stream: { write(chunk: string): unknown }, thrown: boolean): void;
export function resetSink(): void;
