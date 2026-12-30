/**
 * Works out what an address points to. Without prefixes, pages, categories, tags and stories
 * share one set of names, so the order below decides who wins: page, category, tag, story.
 *
 * Old /posts/, /pages/, /category/ and /tag/ addresses redirect to the new ones.
 */
import type { CacheHint, TaxonomyTerm } from "emdash";
import {
	decodeSlug,
	getEmDashCollection,
	getEmDashEntry,
	getTaxonomyTermsWithCacheHint,
} from "emdash";

import { postUrl, termPath, termUrl, wpId } from "./urls";

export type Found =
	| { type: "post" | "page"; entry: { id: string; data: object }; url: string; hint?: CacheHint }
	| { type: "category" | "tag"; path: TaxonomyTerm[]; url: string; hint?: CacheHint };

const LEGACY = new Set(["posts", "pages", "category", "tag"]);

async function findPost(slug: string): Promise<Found | null> {
	const { entry, cacheHint } = await getEmDashEntry("posts", slug);
	return entry ? { type: "post", entry, url: postUrl(entry), hint: cacheHint } : null;
}

async function findPage(slug: string): Promise<Found | null> {
	const { entry, cacheHint } = await getEmDashEntry("pages", slug);
	return entry ? { type: "page", entry, url: `/${slug}/`, hint: cacheHint } : null;
}

async function findTerm(type: "category" | "tag", slug: string): Promise<Found | null> {
	const { data, cacheHint } = await getTaxonomyTermsWithCacheHint(type, { includeCounts: false });
	const path = termPath(data, slug);
	return path ? { type, path, url: termUrl(path), hint: cacheHint } : null;
}

/** A story's number identifies it even after its name changes, as in WordPress. */
async function findNumber(id: number): Promise<Found | null> {
	// Finds nothing (rather than failing) on a site that doesn't have the wp_id field yet.
	const { entries } = await getEmDashCollection("posts", { where: { wp_id: String(id) }, limit: 1 }).catch(() => ({ entries: [] }));
	return entries[0] ? findPost(entries[0].id) : null;
}

export async function resolvePath(raw: string): Promise<{ found: Found; move: boolean } | null> {
	const parts = raw.split("/").filter(Boolean).map((p) => decodeSlug(p) ?? "");
	// Nothing we publish looks like this, so don't ask the database.
	if (!parts.length || parts.length > 6 || parts.some((p) => !p || p.length > 200 || p.includes("."))) return null;

	const last = parts[parts.length - 1];
	const [first] = parts;

	if (parts.length > 1 && LEGACY.has(first)) {
		const found =
			first === "posts" ? await findPost(last)
			: first === "pages" ? await findPage(last)
			: await findTerm(first as "category" | "tag", last);
		return found && { found, move: true };
	}

	if (parts.length === 2 && /^\d{1,15}$/.test(first)) {
		const found = (await findPost(last)) ?? (await findNumber(Number(first)));
		if (!found || found.type !== "post") return null;
		// Until WP2EM has sent a story's number, any number is accepted without redirecting.
		// A permanent redirect here would fight the opposite one once the number arrives.
		const wp = wpId(found.entry);
		return { found, move: wp > 0 && found.url !== `/${first}/${last}/` };
	}

	const found =
		(parts.length === 1 ? await findPage(last) : null) ??
		(await findTerm("category", last)) ??
		(parts.length === 1 ? ((await findTerm("tag", last)) ?? (await findPost(last))) : null);
	if (!found) return null;
	const here = `/${parts.join("/")}/`;
	// /theft/ moves to /crimes/theft/, but /anything/theft/ was never an address.
	if (found.url !== here && parts.length > 1) return null;
	return { found, move: found.url !== here };
}
