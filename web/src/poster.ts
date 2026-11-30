// STUB: the identity agent replaces the body. Keep this exported API.
import type { CardOf, Lang, Profile } from '../../shared/types.js';

/** Draws the 1080x1350 poster and resolves with a PNG blob. */
export async function drawPoster(card: CardOf<'poster'>, profile: Profile, lang: Lang, photo?: Blob | null): Promise<Blob> { throw new Error('stub'); }
