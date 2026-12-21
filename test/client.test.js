const test = require("node:test");
const assert = require("node:assert/strict");
const client = require("../pieria-client");

function fakeFetch(routes, calls = []) {
	return async (url) => {
		calls.push(url);
		const path = url.replace(/^https?:\/\/[^/]+/, "");
		const key = Object.keys(routes).find((k) => path.startsWith(k));
		if (!key) return { ok: false, status: 404, json: async () => ({}) };
		const { status = 200, body } = routes[key];
		return { ok: status < 400, status, json: async () => body };
	};
}

test("pickPlaylist skips empty starter galleries", () => {
	const lists = [
		{ name: "Favorites", artwork_count: 0 },
		{ name: "My Photos", artwork_count: 0 },
		{ name: "Pieria Starter", artwork_count: 120 },
		{ name: "Impressionists", artwork_count: 40 }
	];
	assert.equal(client.pickPlaylist(lists), "Pieria Starter");
});

test("pickPlaylist understands older servers that send artworks instead of a count", () => {
	assert.equal(client.pickPlaylist([{ name: "Empty", artworks: [] }, { name: "Full", artworks: [{ id: 1 }] }]), "Full");
});

test("pickPlaylist returns null when nothing has art or the payload is odd", () => {
	assert.equal(client.pickPlaylist([{ name: "Empty", artwork_count: 0 }]), null);
	assert.equal(client.pickPlaylist([]), null);
	assert.equal(client.pickPlaylist({ detail: "nope" }), null);
	assert.equal(client.pickPlaylist([null, { artwork_count: 3 }]), null);
});

test("baseUrl trims whitespace and trailing slashes", () => {
	assert.equal(client.baseUrl(" http://pi.local:8000// "), "http://pi.local:8000");
});

test("resolvePlaylist asks the summary list and explains an empty server", async () => {
	const calls = [];
	const fetchImpl = fakeFetch({ "/playlists": { body: [{ name: "A", artwork_count: 2 }] } }, calls);
	assert.equal(await client.resolvePlaylist("http://s:8000/", { fetchImpl }), "A");
	assert.deepEqual(calls, ["http://s:8000/playlists?summary=1"]);

	const empty = fakeFetch({ "/playlists": { body: [{ name: "A", artwork_count: 0 }] } });
	await assert.rejects(client.resolvePlaylist("http://s:8000", { fetchImpl: empty }), /no playlists with artworks/);
});

test("fetchNext sends playlist, display ID and direction, URL-encoded", async () => {
	const calls = [];
	const payload = { image_url: "/artworks/7/display.jpg?v=1", display_time: 90, metadata: { title: "T" } };
	const fetchImpl = fakeFetch({ "/next-image": { body: payload } }, calls);
	const data = await client.fetchNext({ serverUrl: "http://s:8000", playlist: "Old Masters & Co", displayId: "hall mirror" }, { fetchImpl });
	assert.deepEqual(data, payload);
	const url = new URL(calls[0]);
	assert.equal(url.pathname, "/next-image");
	assert.equal(url.searchParams.get("playlist_name"), "Old Masters & Co");
	assert.equal(url.searchParams.get("display_id"), "hall mirror");
	assert.equal(url.searchParams.get("direction"), "1");
});

test("HTTP errors carry the status", async () => {
	const fetchImpl = fakeFetch({ "/next-image": { status: 404, body: {} } });
	await assert.rejects(
		client.fetchNext({ serverUrl: "http://s", playlist: "Gone", displayId: "m" }, { fetchImpl }),
		(err) => err.status === 404 && /HTTP 404/.test(err.message)
	);
});
