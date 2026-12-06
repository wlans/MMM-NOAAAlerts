/* MMM-NOAAAlerts Module
 * A Magic Mirror module to display current local weather warnings and alerts.
 * Data is sourced from NOAA CAP alerts via the NOAA API:
 * https://www.weather.gov/documentation/services-web-api
 */
const NOAA_ALERTS_FETCH_MESSAGE = "FETCH_NOAA_ALERTS";

Module.register("MMM-NOAAAlerts", {
	// Module defaults (can be overridden in config.js)
	defaults: {
		debug: false,
		APIURL: "https://api.weather.gov/alerts/active?point=47.593,-122.333",
		updateInterval: 30 * 60 * 1000, // 30 minutes
		rotateInterval: 15 * 1000, // how long each alert stays up when not scrolling
		userAgent: "MagicMirrorMMTSWENG",
		showDescription: true,
		showInstruction: false,
		showNoAlertText: false,
		noAlertText: "There are no active weather alerts in this area",
		removeGap: true,
		// Scroll the description/instruction across instead of clamping it to two lines.
		// With several alerts, the next one comes up only after the text has scrolled all the way off.
		showAsMarquee: false,
		marqueeSpeed: 80, // pixels per second
		marqueeDelay: 2000, // ms to wait after a scroll finishes before the next alert
		// "event": the NWS's own color for each alert type (as on weather.gov's map),
		//          falling back to severity for types it doesn't know.
		// "severity": by NOAA severity (Extreme, Severe, Moderate, Minor, Unknown).
		// "none": no color.
		colorBy: "event",
		eventColors: {}, // e.g. { "Coastal Flood Advisory": "#7CFC00" }
		severityColors: {}, // e.g. { Minor: "#FFFF00" }
		minLuminance: 0.12, // lighten very dark NWS colors so they read on black; 0 = off
		colorHeadline: false // also color the headline line, not just the event name
	},

	APIData: {},
	activeItem: 0,
	rotateTimer: null,
	rotation: 0, // bumps on every (re)start so stale timers/listeners do nothing

	getScripts () {
		return [this.file("noaa-colors.js")];
	},

	getStyles () {
		return ["MMM-NOAAAlerts.css"];
	},

	getTemplate () {
		return "MMM-NOAAAlerts.njk";
	},

	getTemplateData () {
		const alerts = (this.APIData.alerts || []).map((al) => Object.assign({}, al, {
			color: NOAAAlertColors.colorFor(al, this.config),
			descriptionLine: (al.description || "").replace(/\s+/g, " ").trim(),
			instructionLine: (al.instruction || "").replace(/\s+/g, " ").trim()
		}));
		return { config: this.config, APIData: Object.assign({}, this.APIData, { alerts }) };
	},

	getHeader () {
		return this.data.header;
	},

	log (...args) {
		if (this.config.debug) Log.log(`${this.name}:`, ...args);
	},

	notificationReceived (notification) {
		if (notification === "ALL_MODULES_STARTED") {
			this.sendSocketNotification("CONFIG", this.config);
		}
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== NOAA_ALERTS_FETCH_MESSAGE) return;
		this.APIData = payload || {};
		this.log(`received ${(this.APIData.alerts || []).length} alert(s)`);
		this.stopRotation();
		this.activeItem = 0;
		// Start once the new markup is in the page; the first alert shows straight away.
		Promise.resolve(this.updateDom(100)).then(() => setTimeout(() => this.startRotation(), 150));
	},

	alertElements () {
		const root = document.getElementById(this.identifier);
		return root ? [...root.querySelectorAll(".NOAA_Alert .alert[data-index]")] : [];
	},

	stopRotation () {
		this.rotation++;
		clearTimeout(this.rotateTimer);
		this.rotateTimer = null;
		if (this.marqueeAnim) {
			this.marqueeAnim.cancel();
			this.marqueeAnim = null;
		}
	},

	startRotation () {
		this.stopRotation();
		if (this.alertElements().length > 0) this.showAlert(this.activeItem);
	},

	/** Shows alert i, then schedules the next one. */
	showAlert (i) {
		const els = this.alertElements();
		if (els.length === 0) return;
		const run = this.rotation;
		this.activeItem = i % els.length;
		els.forEach((el, idx) => {
			const on = idx === this.activeItem;
			el.classList.toggle("active", on);
			el.classList.toggle("inactive", !on);
		});
		if (this.marqueeAnim) {
			this.marqueeAnim.cancel();
			this.marqueeAnim = null;
		}
		const el = els[this.activeItem];
		const next = () => {
			if (run !== this.rotation) return; // an update came in meanwhile
			this.showAlert(this.activeItem + 1);
		};

		if (this.config.showAsMarquee) {
			const marquee = el.querySelector(".marquee");
			if (marquee) {
				this.runMarquee(marquee, els.length === 1, () => {
					this.rotateTimer = setTimeout(next, this.config.marqueeDelay);
				});
				return;
			}
		}
		if (els.length > 1) this.rotateTimer = setTimeout(next, this.config.rotateInterval);
	},

	/**
	 * Scrolls the text from just past the right edge of its box until its end has
	 * left the left edge, at marqueeSpeed px/s, then calls done. Loops forever
	 * when it's the only alert.
	 *
	 * Uses the Web Animations API: its `finished` promise resolves only when the
	 * scroll has really reached the end, even when a slow device (a Pi driving a
	 * 4K screen) starts or runs the animation late. A timer guessing the length
	 * cut alerts off early there.
	 */
	runMarquee (marquee, loop, done) {
		const run = this.rotation;
		const box = marquee.parentElement;
		const boxWidth = box.clientWidth;
		const textWidth = marquee.scrollWidth;
		if (!boxWidth || !textWidth) {
			// Not laid out yet (module hidden or still fading in): try again shortly.
			this.rotateTimer = setTimeout(() => {
				if (run === this.rotation) this.runMarquee(marquee, loop, done);
			}, 1000);
			return;
		}
		const seconds = Math.max((boxWidth + textWidth) / Math.max(this.config.marqueeSpeed, 1), 1);
		this.log(`scrolling ${textWidth}px of text over ${seconds.toFixed(1)}s`);
		const anim = marquee.animate(
			[{ transform: `translateX(${boxWidth}px)` }, { transform: `translateX(${-textWidth}px)` }],
			{ duration: seconds * 1000, iterations: loop ? Infinity : 1, easing: "linear", fill: "forwards" }
		);
		this.marqueeAnim = anim;
		if (loop) return;
		let finished = false;
		const finish = () => {
			if (finished || run !== this.rotation || this.marqueeAnim !== anim) return; // replaced meanwhile
			finished = true;
			clearTimeout(this.rotateTimer);
			done();
		};
		anim.finished.then(finish).catch(() => { /* cancelled by a newer rotation */ });
		// Guard against a page that has stopped drawing (the animation clock doesn't move):
		// move on only if the scroll has made no progress at all for a whole scroll's length.
		// A scroll that is merely running late keeps making progress, so it is never cut short.
		let lastTime = -1;
		let stalledSince = performance.now();
		const watch = () => {
			if (finished || run !== this.rotation) return;
			const t = anim.currentTime || 0;
			if (t !== lastTime) {
				lastTime = t;
				stalledSince = performance.now();
			} else if (performance.now() - stalledSince > seconds * 1000 + 10000) {
				this.log("marquee made no progress; moving on");
				finish();
				return;
			}
			this.rotateTimer = setTimeout(watch, 1000);
		};
		this.rotateTimer = setTimeout(watch, 1000);
	},

	suspend () {
		this.stopRotation();
	},

	resume () {
		this.startRotation();
	}
});
