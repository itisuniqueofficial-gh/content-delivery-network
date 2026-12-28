// Cloudflare Pages Function: POST /api/diagnose. Logic lives in edge/ so it can be unit tested.
import { createDiagnoseHandler, json } from '../../edge/handler.js';

const handle = createDiagnoseHandler();

/** @param {{ request: Request }} context */
export function onRequestPost(context) {
  return handle(context.request);
}

/** Any other method gets 405, like the Node server. */
export function onRequest() {
  return json(405, { ok: false, error: { code: 'method_not_allowed', message: 'Use POST.' } }, { allow: 'POST' });
}
