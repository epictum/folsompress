/**
 * Public addresses, identical to the city's WordPress site:
 *
 *   story     /473416/story-name/   (473416 is the WordPress post ID, sent by WP2EM)
 *   category  /crimes/theft/
 *   tag       /burglary/
 *   page      /about/
 *
 * A story written in EmDash has no WordPress ID and lives at /story-name/.
 * Every link in the theme goes through here. resolve-path.ts does the reverse.
 */
import type { TaxonomyTerm } from "emdash";

type PostLike = { id: string; data: object };

/** The WordPress post ID, or 0 for a story that didn't come from WordPress. */
export const wpId = (post: PostLike) => Number((post.data as { wp_id?: unknown }).wp_id) || 0;

export function postUrl(post: PostLike): string {
	const wp = wpId(post);
	return wp > 0 ? `/${wp}/${post.id}/` : `/${post.id}/`;
}

/** The path to a term, parents first, or null when it isn't in the tree. */
export function termPath(terms: TaxonomyTerm[], slug: string): TaxonomyTerm[] | null {
	for (const term of terms) {
		if (term.slug === slug) return [term];
		const below = termPath(term.children, slug);
		if (below) return [term, ...below];
	}
	return null;
}

export const termUrl = (path: TaxonomyTerm[]) => `/${path.map((t) => t.slug).join("/")}/`;

export const tagUrl = (slug: string) => `/${slug}/`;

/** Menu items made by EmDash still use its own prefixes. */
export const menuUrl = (url: string) => url.replace(/^\/(?:posts|pages|category|tag)\/([^/?#]+)\/?(?=$|[?#])/, "/$1/");
