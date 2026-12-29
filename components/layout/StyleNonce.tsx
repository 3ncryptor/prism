"use client";

import { setNonce } from "get-nonce";

/**
 * Open dialogs stop the page behind from scrolling with a style tag that they add themselves.
 * Our content policy allows a style tag only if it carries this page's nonce, so they are told it here.
 */
export function StyleNonce({ nonce }: { nonce: string }) {
  setNonce(nonce);
  return null;
}
