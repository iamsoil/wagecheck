import type { APIRoute } from 'astro';
import { OPENAPI_DOCUMENT } from '../../utils/openapi.ts';

/**
 * Prerendered OpenAPI description of the public API, served at /openapi.json.
 *
 * Competitors in this space all publish a machine-readable spec
 * (takehomeapi, calcbloc, taxscope) and ours was a 404. It is generated from
 * the same source of truth as the handlers so it cannot drift from them
 * silently.
 */
export const GET: APIRoute = () => {
  return new Response(JSON.stringify(OPENAPI_DOCUMENT, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
