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
		marqueeSpeed: 35, // pixels per second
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

	start () {
		if (this.config.debug) setInterval(() => this.reportStatus(), 30 * 1000);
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
		this.cancelMarquee();
	},

	cancelMarquee () {
		if (this.marqueeFrame) cancelAnimationFrame(this.marqueeFrame);
		this.marqueeFrame = null;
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
		this.cancelMarquee();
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
	 * Moved frame by frame from JavaScript (requestAnimationFrame) rather than
	 * handed to the GPU as a CSS/Web animation: on a Pi driving a 4K screen the
	 * very wide text strip may be too big for the GPU to animate. Because the code
	 * moves the text itself, it knows exactly when the end has left the screen.
	 * A slow frame moves the text at most a quarter second's worth, so a struggling
	 * device scrolls a little slower but never skips text.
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
		const speed = Math.max(Number(this.config.marqueeSpeed) || 35, 1);
		const seconds = (boxWidth + textWidth) / speed;
		this.log(`scrolling ${textWidth}px of text across ${boxWidth}px, about ${seconds.toFixed(1)}s`);
		let pos = boxWidth;
		let last = null;
		let finished = false;
		this.lastFrameAt = performance.now();
		marquee.style.transform = `translateX(${pos}px)`;
		const finish = () => {
			if (finished || run !== this.rotation) return;
			finished = true;
			this.cancelMarquee();
			clearTimeout(this.rotateTimer);
			done();
		};
		const frame = (ts) => {
			if (finished || run !== this.rotation) return;
			this.frames = (this.frames || 0) + 1;
			this.lastFrameAt = performance.now();
			if (last !== null) pos -= (speed * Math.min(ts - last, 250)) / 1000;
			last = ts;
			if (pos <= -textWidth) {
				if (loop) {
					pos = boxWidth;
				} else {
					marquee.style.transform = `translateX(${-textWidth}px)`;
					finish();
					return;
				}
			}
			marquee.style.transform = `translateX(${pos.toFixed(1)}px)`;
			this.marqueeFrame = requestAnimationFrame(frame);
		};
		this.marqueeFrame = requestAnimationFrame(frame);
		if (loop) return;
		// Guard against a page that has stopped drawing frames altogether: move on
		// only after no frame at all for a whole scroll's length. A slow page still
		// draws frames, so its scroll is never cut short.
		const watch = () => {
			if (finished || run !== this.rotation) return;
			if (performance.now() - this.lastFrameAt > seconds * 1000 + 10000) {
				this.log("no frames drawn; moving on");
				finish();
				return;
			}
			this.rotateTimer = setTimeout(watch, 1000);
		};
		this.rotateTimer = setTimeout(watch, 1000);
	},

	/**
	 * With debug: true, every screen showing the mirror reports what it is doing to
	 * MagicMirror's server log (pm2 logs), so a kiosk you can't open devtools on
	 * (FullPageOS) can still be checked.
	 */
	reportStatus () {
		const root = document.getElementById(this.identifier);
		const active = root && root.querySelector(".alert.active");
		const mq = active && active.querySelector(".marquee");
		const frames = this.frames || 0;
		this.frames = 0;
		this.sendSocketNotification("NOAA_STATUS", {
			browser: (navigator.userAgent.match(/(Chrom\w+|Electron)\/[\d.]+/g) || [navigator.userAgent]).join(" "),
			screen: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
			visible: document.visibilityState,
			alerts: this.alertElements().length,
			showing: active ? `${this.activeItem + 1}: ${(active.querySelector(".event") || active).textContent.trim()}` : "none",
			alertDisplay: active ? getComputedStyle(active).display : null,
			marquee: mq ? {
				transform: mq.style.transform,
				text: mq.scrollWidth,
				box: mq.parentElement.clientWidth
			} : null,
			framesPerSecond: Math.round(frames / 30),
			codeVersion: "raf-1"
		});
	},

	suspend () {
		this.stopRotation();
	},

	resume () {
		this.startRotation();
	}
});
