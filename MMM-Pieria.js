/* global Module, Log */

/**
 * MMM-Pieria
 * A MagicMirror² module that shows the current curated artwork + museum placard
 * from a running Pieria server (https://github.com/pieria-art/Pieria).
 *
 * It is a thin client over the server's existing display feed: node_helper.js GETs
 * /next-image, which returns the image URL, the placard metadata, and the display cadence.
 * Each call advances the server's rotation for this display_id, so the module asks once per
 * cycle on a timer (honoring the server's display_time by default) and never rapid-polls.
 */
Module.register("MMM-Pieria", {
	defaults: {
		serverUrl: "http://localhost:8000", // base URL of your Pieria server
		playlist: "", // playlist name; blank = the first playlist that has artworks in it
		displayId: "magicmirror", // identifies this display to the server's rotation state
		updateInterval: 0, // ms between artworks; 0 = honor the server's display_time
		minRefresh: 15000, // never refresh faster than this (ms) — protects the server
		retryDelay: 20000, // wait this long (ms) before retrying after a fetch error
		showImage: true,
		showPlacard: true,
		showDescription: true,
		maxDescriptionChars: 0, // 0 = no truncation
		crossfade: true,
		imageMaxHeight: null, // e.g. "70vh" or "600px"; null = let CSS/region decide
		imageSize: "full" // "full" = the server's display image; "preview" = fitted in 1920x1080 (lighter on a Pi 3 or Zero)
	},

	start() {
		Log.info(`Starting module: ${this.name}`);
		this.current = null; // last successful /next-image payload
		this.status = "Connecting to Pieria…";
		this.timer = null;
		this.requestNext();
	},

	getStyles() {
		return ["MMM-Pieria.css"];
	},

	// ---- networking (done by node_helper.js) -----------------------------

	// Join the configured server base with a (possibly relative) path, for the <img> the browser loads.
	absUrl(path) {
		if (!path) return "";
		if (/^https?:\/\//i.test(path)) return path;
		return this.config.serverUrl.replace(/\/+$/, "") + path;
	},

	// The image the browser loads. "preview" is the server's cached 1920x1080 fit of the whole artwork.
	imageUrl(data) {
		const id = data.metadata && data.metadata.id;
		if (this.config.imageSize === "preview" && id) return this.absUrl(`/artworks/${encodeURIComponent(id)}/preview`);
		return this.absUrl(data.image_url);
	},

	requestNext() {
		this.sendSocketNotification("PIERIA_FETCH", {
			identifier: this.identifier,
			serverUrl: this.config.serverUrl,
			playlist: this.config.playlist,
			displayId: this.config.displayId
		});
	},

	socketNotificationReceived(notification, payload) {
		// One helper serves every MMM-Pieria instance on the mirror: only take our own replies.
		if (!payload || payload.identifier !== this.identifier) return;
		if (notification === "PIERIA_RESULT") {
			this.current = payload.data;
			this.status = null;
			this.updateDom(this.config.crossfade ? 1000 : 0);
			this.scheduleNext(this.nextDelay(payload.data));
		} else if (notification === "PIERIA_ERROR") {
			Log.error(`${this.name}: ${payload.message}`);
			// Keep showing the last good artwork if we have one; otherwise say what is wrong.
			if (!this.current) {
				this.status = `Can't show art from Pieria at ${this.config.serverUrl}: ${payload.message}`;
				this.updateDom(0);
			}
			this.scheduleNext(this.config.retryDelay);
		}
	},

	// How long to wait before the next artwork. Honor the server's per-content
	// display_time unless the user pinned updateInterval; never go below minRefresh.
	nextDelay(data) {
		const fromServer = (data && data.display_time ? data.display_time : 60) * 1000;
		const wanted = this.config.updateInterval > 0 ? this.config.updateInterval : fromServer;
		return Math.max(wanted, this.config.minRefresh);
	},

	scheduleNext(delayMs) {
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => this.requestNext(), delayMs);
	},

	// ---- rendering --------------------------------------------------------

	// Pure metadata -> display strings. Kept side-effect-free so it can be unit-tested
	// without a DOM or the MagicMirror runtime.
	buildPlacard(metadata) {
		const m = metadata || {};
		const bits = [m.date_display || m.creation_date, m.medium].filter(Boolean);
		return {
			title: m.title || "Untitled",
			artist: m.agent_name || "Unknown Artist",
			meta: bits.join("  ·  "),
			description: m.description || "",
			// ADR-142 decision A: CC BY only — an unobtrusive credit line under the placard text.
			credit: (m.requires_attribution && m.attribution)
				? `${m.attribution} · ${m.license_name || "CC BY 4.0"}` : ""
		};
	},

	truncate(text, max) {
		if (!max || !text || text.length <= max) return text;
		return text.slice(0, max).replace(/\s+\S*$/, "") + "…";
	},

	getDom() {
		const wrapper = document.createElement("div");
		wrapper.className = "MMM-Pieria";

		if (!this.current) {
			const status = document.createElement("div");
			status.className = "sd-status dimmed light small";
			status.textContent = this.status || "Loading…";
			wrapper.appendChild(status);
			return wrapper;
		}

		const data = this.current;

		if (this.config.showImage && data.image_url) {
			const img = document.createElement("img");
			img.className = "sd-image";
			img.src = this.imageUrl(data);
			img.alt = (data.metadata && data.metadata.title) || "Artwork";
			if (this.config.imageMaxHeight) img.style.maxHeight = this.config.imageMaxHeight;
			wrapper.appendChild(img);
		}

		if (this.config.showPlacard) {
			const p = this.buildPlacard(data.metadata);
			const placard = document.createElement("div");
			placard.className = "sd-placard";

			const title = document.createElement("div");
			title.className = "sd-title bright";
			title.textContent = p.title;
			placard.appendChild(title);

			const artist = document.createElement("div");
			artist.className = "sd-artist";
			artist.textContent = p.artist;
			placard.appendChild(artist);

			if (p.meta) {
				const meta = document.createElement("div");
				meta.className = "sd-meta dimmed small";
				meta.textContent = p.meta;
				placard.appendChild(meta);
			}

			if (this.config.showDescription && p.description) {
				const desc = document.createElement("div");
				desc.className = "sd-description small";
				desc.textContent = this.truncate(p.description, this.config.maxDescriptionChars);
				placard.appendChild(desc);
			}

			if (p.credit) {
				const credit = document.createElement("div");
				credit.className = "sd-credit dimmed small";
				credit.textContent = p.credit;
				placard.appendChild(credit);
			}

			wrapper.appendChild(placard);
		}

		return wrapper;
	}
});
