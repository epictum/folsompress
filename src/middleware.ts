/**
 * Two small fixes to what EmDash does by itself:
 *
 * 1. Purge the edge cache when the Simple Code Snippets plugin is saved.
 *
 * The snippet is injected into every public page, but EmDash only purges the
 * edge cache (see astro.config.mjs) for content, menus, settings and the like.
 * Plugins can't purge it themselves, so without this a saved snippet would
 * only appear once each cached page expired (up to MAX_AGE, plus one visit).
 *
 * After a successful POST to the plugin's save or delete route, purge every
 * page carrying SITE_TAG, which all edge rules in astro.config.mjs add.
 *
 * 2. Put the WordPress addresses in the sitemap. EmDash builds sitemap links from the name
 *    alone, so stories would be missing their number and pages would keep /pages/.
 *
 * ROLLBACK: delete this file and redeploy. Nothing else depends on it.
 */

import { defineMiddleware, sequence } from "astro:middleware";

/** Keep in sync with SITE_TAG in astro.config.mjs. */
const SITE_TAG = "site";

const SNIPPET_WRITE_ROUTE =
	/^\/_emdash\/api\/plugins\/simple-code-snippets\/settings\/(save|delete)\/?$/;

const purgeSnippets = defineMiddleware(async (context, next) => {
	const response = await next();

	if (
		context.request.method === "POST" &&
		response.ok &&
		SNIPPET_WRITE_ROUTE.test(context.url.pathname) &&
		context.cache?.enabled
	) {
		try {
			await context.cache.invalidate({ tags: [SITE_TAG] });
		} catch (error) {
			// The save itself succeeded; pages will still refresh on their own.
			console.warn("[snippets] edge cache purge failed", error);
		}
	}

	return response;
});

const SITEMAP = /^\/sitemap-(posts|pages)(?:-\d+)?\.xml$/;

const sitemapAddresses = defineMiddleware(async (context, next) => {
	const response = await next();
	const kind = SITEMAP.exec(context.url.pathname)?.[1];
	if (!kind || !response.ok) return response;

	const xml = await response.text();
	const LOC = /<loc>(https?:\/\/[^/<]+)\/(?:(?:posts|pages)\/)?([^/<]+)\/?<\/loc>/g;
	const numbers = new Map<string, number>();
	const db = context.locals.emdash?.db as any;
	if (kind === "posts" && db) {
		const slugs = [...xml.matchAll(LOC)].map((m) => decodeURIComponent(m[2]));
		try {
			// D1 accepts at most 100 values per query.
			for (let i = 0; i < slugs.length; i += 90) {
				const rows = await db.selectFrom("ec_posts").select(["slug", "wp_id"]).where("slug", "in", slugs.slice(i, i + 90)).execute();
				for (const row of rows) if (row.wp_id) numbers.set(row.slug, row.wp_id);
			}
		} catch (error) {
			console.warn("[sitemap] no WordPress numbers available", error);
		}
	}
	const fixed = xml.replace(LOC, (_, origin, slug) => {
		const wp = numbers.get(decodeURIComponent(slug));
		return `<loc>${origin}/${wp ? `${wp}/` : ""}${slug}/</loc>`;
	});
	const headers = new Headers(response.headers);
	headers.delete("content-length");
	return new Response(fixed, { status: response.status, headers });
});

export const onRequest = sequence(purgeSnippets, sitemapAddresses);
