/* VNmessenger v155 — /api/ytm  (Vercel Edge Function). Logic lives in ./_lib/ytmproxy.js (shared with Cloudflare Pages and Netlify). */
import { handleYtm } from './_lib/ytmproxy.js';
export const config = { runtime: 'edge' };
export default function handler(request) { return handleYtm(request, typeof process !== 'undefined' ? process.env : {}); }
