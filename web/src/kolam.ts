// STUB: the identity agent replaces the body. Keep this exported API.
export type KolamState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type Kolam = { set(state: KolamState): void; level(v: number): void; destroy(): void };

/** Mounts Saathi's living mark inside `el`. `level` is optional mic volume 0..1; the mark must look alive without it. */
export function mountKolam(el: HTMLElement, opts?: { size?: number }): Kolam { throw new Error('stub'); }
