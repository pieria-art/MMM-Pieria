// Loads the front-end module with a stub MagicMirror² runtime and checks its non-DOM logic.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadModule() {
	let registered = null;
	const context = {
		Module: { register: (name, def) => { registered = { name, def }; } },
		Log: { info() {}, warn() {}, error() {} }
	};
	vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "MMM-Pieria.js"), "utf8"), context);
	return registered;
}

function instance(config = {}) {
	const { name, def } = loadModule();
	const mod = Object.create(def);
	mod.name = name;
	mod.identifier = "module_3_MMM-Pieria";
	mod.config = { ...def.defaults, ...config };
	mod.sent = [];
	// Clone into this realm: objects built inside the vm context fail deepStrictEqual on prototype.
	mod.sendSocketNotification = (n, p) => mod.sent.push([n, JSON.parse(JSON.stringify(p))]);
	mod.doms = 0;
	mod.updateDom = () => { mod.doms += 1; };
	mod.delays = [];
	mod.scheduleNext = (ms) => mod.delays.push(ms);
	return mod;
}

test("registers as MMM-Pieria", () => {
	assert.equal(loadModule().name, "MMM-Pieria");
});

test("start asks the helper with this instance's identifier and config", () => {
	const mod = instance({ serverUrl: "http://pi:8000", playlist: "Dutch", displayId: "hall" });
	mod.start();
	assert.deepEqual(mod.sent, [["PIERIA_FETCH", {
		identifier: "module_3_MMM-Pieria", serverUrl: "http://pi:8000", playlist: "Dutch", displayId: "hall"
	}]]);
});

test("ignores replies meant for another instance", () => {
	const mod = instance();
	mod.start();
	mod.socketNotificationReceived("PIERIA_RESULT", { identifier: "module_9_MMM-Pieria", data: { display_time: 60 } });
	assert.equal(mod.current, null);
	assert.equal(mod.doms, 0);
});

test("a result is shown and the next one is timed from display_time", () => {
	const mod = instance();
	mod.start();
	mod.socketNotificationReceived("PIERIA_RESULT", { identifier: mod.identifier, data: { display_time: 120 } });
	assert.equal(mod.doms, 1);
	assert.deepEqual(mod.delays, [120000]);
});

test("an error keeps the last artwork and retries", () => {
	const mod = instance({ retryDelay: 5000 });
	mod.start();
	mod.socketNotificationReceived("PIERIA_RESULT", { identifier: mod.identifier, data: { display_time: 60 } });
	mod.socketNotificationReceived("PIERIA_ERROR", { identifier: mod.identifier, message: "HTTP 500" });
	assert.deepEqual(mod.current, { display_time: 60 });
	assert.equal(mod.doms, 1);
	assert.deepEqual(mod.delays, [60000, 5000]);
});

test("an error before any artwork shows a status", () => {
	const mod = instance({ serverUrl: "http://pi:8000" });
	mod.start();
	mod.socketNotificationReceived("PIERIA_ERROR", { identifier: mod.identifier, message: "fetch failed" });
	assert.match(mod.status, /pi:8000.*fetch failed/);
	assert.equal(mod.doms, 1);
});

test("nextDelay honours updateInterval and the minRefresh floor", () => {
	const mod = instance({ updateInterval: 0, minRefresh: 15000 });
	assert.equal(mod.nextDelay({ display_time: 5 }), 15000);
	assert.equal(mod.nextDelay({}), 60000);
	const pinned = instance({ updateInterval: 300000 });
	assert.equal(pinned.nextDelay({ display_time: 30 }), 300000);
});

test("absUrl joins relative image paths to the server", () => {
	const mod = instance({ serverUrl: "http://pi:8000/" });
	assert.equal(mod.absUrl("/artworks/1/display.jpg"), "http://pi:8000/artworks/1/display.jpg");
	assert.equal(mod.absUrl("https://cdn.example/x.jpg"), "https://cdn.example/x.jpg");
	assert.equal(mod.absUrl(""), "");
});

test("buildPlacard fills gaps and adds the CC BY credit only when required", () => {
	const mod = instance();
	const bare = mod.buildPlacard({});
	assert.equal(bare.title, "Untitled");
	assert.equal(bare.artist, "Unknown Artist");
	assert.equal(bare.credit, "");
	const full = mod.buildPlacard({
		title: "Haystacks", agent_name: "Claude Monet", date_display: "1891", medium: "Oil on canvas",
		requires_attribution: true, attribution: "Photo: A. Person"
	});
	assert.equal(full.meta, "1891  ·  Oil on canvas");
	assert.equal(full.credit, "Photo: A. Person · CC BY 4.0");
});

test("truncate cuts on a word boundary", () => {
	const mod = instance();
	assert.equal(mod.truncate("one two three four", 9), "one two…");
	assert.equal(mod.truncate("short", 0), "short");
});

test("imageSize picks the full display image or the lighter preview", () => {
	const data = { image_url: "/artworks/7/display.jpg?v=1", metadata: { id: 7 } };
	assert.equal(instance({ serverUrl: "http://pi:8000" }).imageUrl(data), "http://pi:8000/artworks/7/display.jpg?v=1");
	assert.equal(instance({ serverUrl: "http://pi:8000", imageSize: "preview" }).imageUrl(data), "http://pi:8000/artworks/7/preview");
	assert.equal(instance({ imageSize: "preview", serverUrl: "http://pi:8000" }).imageUrl({ image_url: "/x.jpg" }), "http://pi:8000/x.jpg");
});
