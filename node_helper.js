/**
 * MMM-Pieria node helper: does the network calls on MagicMirror²'s server side (see pieria-client.js
 * for why) and hands each result back to the module instance that asked for it.
 */
const NodeHelper = require("node_helper");
const Log = require("logger");
const client = require("./pieria-client");

module.exports = NodeHelper.create({
	start() {
		// Playlist picked automatically, per module instance (identifier), when the config leaves it blank.
		this.autoPlaylists = {};
	},

	async socketNotificationReceived(notification, payload) {
		if (notification !== "PIERIA_FETCH" || !payload || !payload.identifier) return;
		const { identifier, serverUrl, displayId } = payload;
		let playlist = payload.playlist;
		const auto = !playlist;
		try {
			if (auto) {
				playlist = this.autoPlaylists[identifier] || await client.resolvePlaylist(serverUrl);
				if (!this.autoPlaylists[identifier]) {
					this.autoPlaylists[identifier] = playlist;
					Log.info(`MMM-Pieria: no playlist configured, showing "${playlist}"`);
				}
			}
			const data = await client.fetchNext({ serverUrl, playlist, displayId });
			this.sendSocketNotification("PIERIA_RESULT", { identifier, data });
		} catch (err) {
			// A picked playlist may have been emptied, renamed or deleted: pick again next time.
			if (auto) delete this.autoPlaylists[identifier];
			Log.warn(`MMM-Pieria: ${err.message}`);
			this.sendSocketNotification("PIERIA_ERROR", { identifier, message: err.message });
		}
	}
});
