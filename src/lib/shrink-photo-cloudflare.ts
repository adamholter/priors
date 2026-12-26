/** Workers cannot run sharp: `/api/photo` then redirects to the image resizer. */
export const shrinkPhoto = async (bytes: Uint8Array, side: number): Promise<Uint8Array<ArrayBuffer>> => {
  throw new Error(`No image library on Workers (${bytes.length} bytes to ${side}px)`);
};
