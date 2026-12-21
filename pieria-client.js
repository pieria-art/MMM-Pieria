/**
 * Talks to a Pieria server from MagicMirror²'s Node side (node_helper.js).
 *
 * Fetching here, not in the browser, means the server's cross-origin rules never apply: Pieria only
 * lets other web pages read its public display feed, not its playlist list. Only the image itself is
 * loaded by the browser, and an <img> needs no CORS.
 *
 * Kept free of MagicMirror² imports so it can be tested with plain `node --test`.
 */

const DEFAULT_TIMEOUT_MS = 12000;

function baseUrl(serverUrl) {
	return String(serverUrl || "").trim().replace(/\/+$/, "");
}

/**
 * Choose the playlist to show when none is configured: the first one that has artworks in it.
 * A fresh Pieria install creates a few empty starter galleries before the art pack lands, so the
 * first playlist in the list is often empty.
 */
function pickPlaylist(lists) {
	if (!Array.isArray(lists)) return null;
	const named = lists.filter((p) => p && typeof p.name === "string" && p.name);
	// Servers before 1.1.5 ignore ?summary=1 and send each playlist's artworks instead of a count.
	const count = (p) => (Array.isArray(p.artworks) ? p.artworks.length : Number(p.artwork_count) || 0);
	const withArt = named.find((p) => count(p) > 0);
	return withArt ? withArt.name : null;
}

async function getJson(url, { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
	const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
	if (!res.ok) {
		const err = new Error(`HTTP ${res.status} from ${url}`);
		err.status = res.status;
		throw err;
	}
	return res.json();
}

async function resolvePlaylist(serverUrl, opts) {
	const lists = await getJson(`${baseUrl(serverUrl)}/playlists?summary=1`, opts);
	const name = pickPlaylist(lists);
	if (!name) throw new Error("the Pieria server has no playlists with artworks in them yet");
	return name;
}

/** Ask the server for the next artwork. Each call advances the rotation for this display ID. */
async function fetchNext({ serverUrl, playlist, displayId }, opts) {
	const params = new URLSearchParams({
		playlist_name: playlist,
		display_id: displayId,
		direction: "1"
	});
	return getJson(`${baseUrl(serverUrl)}/next-image?${params.toString()}`, opts);
}

module.exports = { baseUrl, pickPlaylist, getJson, resolvePlaylist, fetchNext };
