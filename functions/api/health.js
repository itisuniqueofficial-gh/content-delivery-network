// Cloudflare Pages Function: GET /api/health.
import { healthResponse } from '../../edge/handler.js';

export function onRequestGet() {
  return healthResponse();
}
