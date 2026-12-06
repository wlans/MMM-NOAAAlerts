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
		// Roll the description/instruction: long text is split into pages of rollLines
		// lines; each new page rolls down from the top and pushes the old one out (like
		// phosphor's Roll page effect). The next alert comes after the last page.
		// Takes precedence over showAsMarquee.
		showAsRoll: true,
		rollHeadline: true, // put the headline in the roll too, so the title is just the event name
		rollLines: 2, // lines of text per page
		rollPageTime: 0, // ms each page stays up; 0 = by length (about 3 words a second, at least 4 s)
		rollSpeed: 450, // ms for one roll
		rollDelay: 1000, // ms to wait after the last page before the next alert
		// How each page comes in: "roll" (drops in from the top), "fade" (crossfade),
		// "type" (types itself out), "scroll" (the text creeps upward like film credits).
		rollStyle: "roll",
		// How to show there's more text: "dots", "count", "progress", "edge", "arrow",
		// "none", or several, e.g. "dots,progress".
		rollIndicator: "arrow",
		// Shorten NOAA's text to its "* WHAT..." and "* WHEN..." parts (where it has them).
		showSeverity: true, // "(Minor)", "(Severe)" etc. after the event name
		showAlertCount: true, // "2 of 4" before the event name when there's more than one alert
		shortText: false,
		shortTextParts: ["WHAT", "WHEN"],
		// Scroll the description/instruction across instead (used when showAsRoll is false).
		// With several alerts, the next one comes up only after the text has scrolled all the way off.
		showAsMarquee: false,
		marqueeSpeed: 35, // pixels per second
		marqueeDelay: 2000, // ms to wait after a scroll finishes before the next alert
		// "css": one plain CSS animation per pass. "js": moved frame by frame from JavaScript.
		marqueeMode: "css",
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
			descriptionLine: this.shorten(al.description || "").replace(/\s+/g, " ").trim(),
			instructionLine: (al.instruction || "").replace(/\s+/g, " ").trim()
		}));
		return { config: this.config, APIData: Object.assign({}, this.APIData, { alerts }) };
	},

	/** With shortText, keeps only the "* WHAT..." / "* WHEN..." parts of NOAA's text. */
	shorten (text) {
		if (!this.config.shortText) return text;
		const parts = [];
		const re = /\*\s*([A-Z][A-Z ]+?)\.\.\.([\s\S]*?)(?=\n\s*\*\s*[A-Z][A-Z ]+?\.\.\.|$)/g;
		let m;
		while ((m = re.exec(text))) {
			if (this.config.shortTextParts.includes(m[1].trim())) parts.push(`${m[1].trim().charAt(0)}${m[1].trim().slice(1).toLowerCase()}: ${m[2].trim()}`);
		}
		return parts.length ? parts.join(" ") : text;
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
		this.rolling = false;
		if (this.marqueeFrame) cancelAnimationFrame(this.marqueeFrame);
		this.marqueeFrame = null;
		if (this.cssMarquee) {
			const { el, onEnd } = this.cssMarquee;
			this.cssMarquee = null;
			el.removeEventListener("animationend", onEnd);
			el.classList.remove("scrolling");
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
		this.cancelMarquee();
		const el = els[this.activeItem];
		const next = () => {
			if (run !== this.rotation) return; // an update came in meanwhile
			this.showAlert(this.activeItem + 1);
		};

		if (this.config.showAsRoll) {
			const roll = el.querySelector(".rollBox");
			if (roll) {
				this.runRoll(roll, els.length === 1, () => {
					this.rotateTimer = setTimeout(next, this.config.rollDelay);
				});
				return;
			}
		} else if (this.config.showAsMarquee) {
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
		if (this.config.marqueeMode === "js") this.runMarqueeJs(marquee, loop, done);
		else this.runMarqueeCss(marquee, loop, done);
	},

	/**
	 * Roll: the text is split into pages that fit rollLines lines of the box. Each
	 * page stays up long enough to read, then the next one drops in from the top
	 * and pushes it out the bottom. After the last page, done() (the next alert).
	 * Only short transitions on a small box, so it is light work even for a Pi.
	 */
	runRoll (box, loop, done) {
		const run = this.rotation;
		const source = box.querySelector(".roll-text");
		if (!box.dataset.fullText) box.dataset.fullText = (source ? source.textContent : "").replace(/\s+/g, " ").trim();
		const text = box.dataset.fullText;
		const width = box.clientWidth;
		if (!width) {
			this.rotateTimer = setTimeout(() => {
				if (run === this.rotation) this.runRoll(box, loop, done);
			}, 1000);
			return;
		}
		const style = this.config.rollStyle;
		box.classList.remove("style-roll", "style-fade", "style-type", "style-scroll", "edge-fade");
		box.classList.add(`style-${style}`);
		const pages = this.rollPages(box, text);
		this.log(`roll (${style}): ${pages.length} page(s) of ${this.config.rollLines} line(s)`);
		box.querySelectorAll(".roll-page").forEach((el) => el.remove());
		this.rolling = true;
		const holdFor = (t) => {
			if (this.config.rollPageTime > 0) return this.config.rollPageTime;
			const words = t.split(" ").length;
			return Math.max(4000, (words / 3) * 1000);
		};
		const indicator = this.makeIndicator(box, pages.length);
		const makePage = (t) => {
			const el = document.createElement("div");
			el.className = "roll-page";
			el.textContent = t;
			box.appendChild(el);
			return el;
		};

		if (style === "scroll") {
			this.runCredits(box, pages, loop, done, indicator, run);
			return;
		}

		let index = 0;
		let current = makePage(style === "type" ? "" : pages[0]);
		const typeOut = (el, t) => {
			// Types the page out over about a third of its hold time (at most 3 s).
			const total = Math.min(3000, holdFor(t) / 3);
			const perChar = total / Math.max(t.length, 1);
			let n = 0;
			const tick = () => {
				if (run !== this.rotation || !el.isConnected) return;
				n = Math.min(t.length, n + Math.max(1, Math.round(50 / perChar)));
				el.textContent = t.slice(0, n);
				if (n < t.length) setTimeout(tick, 50);
			};
			tick();
		};
		if (style === "type") typeOut(current, pages[0]);
		indicator.show(0, holdFor(pages[0]));

		const step = () => {
			if (run !== this.rotation || !this.rolling) return;
			const nextIndex = index + 1;
			if (nextIndex >= pages.length && !loop) {
				this.rolling = false;
				done();
				return;
			}
			if (pages.length === 1) {
				// A single page that fits: nothing to roll; just keep it up.
				indicator.show(0, holdFor(pages[0]));
				this.rotateTimer = setTimeout(step, holdFor(pages[0]));
				return;
			}
			index = nextIndex % pages.length;
			const outgoing = current;
			if (style === "type") {
				current = outgoing;
				typeOut(current, pages[index]);
			} else {
				const incoming = makePage(pages[index]);
				incoming.classList.add("enter");
				void incoming.offsetHeight; // start from the entering position
				incoming.classList.remove("enter");
				outgoing.classList.add("leave");
				current = incoming;
				setTimeout(() => outgoing.remove(), this.config.rollSpeed + 100);
			}
			indicator.show(index, this.config.rollSpeed + holdFor(pages[index]));
			this.rotateTimer = setTimeout(step, this.config.rollSpeed + holdFor(pages[index]));
		};
		this.rotateTimer = setTimeout(step, holdFor(pages[0]));
	},

	/**
	 * rollStyle "scroll": all the pages in one column that creeps upward through the
	 * box, like film credits, at about one line per (hold time / rollLines).
	 */
	runCredits (box, pages, loop, done, indicator, run) {
		const strip = document.createElement("div");
		strip.className = "roll-page roll-strip";
		strip.textContent = pages.join(" ");
		box.appendChild(strip);
		const boxHeight = box.clientHeight;
		const textHeight = strip.scrollHeight;
		if (textHeight <= boxHeight + 1) {
			// Fits: nothing to scroll.
			indicator.show(0, 4000);
			this.rotateTimer = setTimeout(() => {
				if (run !== this.rotation) return;
				if (loop) this.runCredits(box, pages, loop, done, indicator, run);
				else { this.rolling = false; done(); }
			}, Math.max(4000, (pages[0].split(" ").length / 3) * 1000));
			return;
		}
		const words = pages.join(" ").split(" ").length;
		const readMs = Math.max(6000, (words / 3) * 1000);
		const distance = textHeight - boxHeight;
		const pause = 2000; // hold at the top and at the bottom
		strip.style.transition = "none";
		strip.style.transform = "translateY(0)";
		indicator.show(0, readMs + pause * 2, pages.length);
		this.rotateTimer = setTimeout(() => {
			if (run !== this.rotation) return;
			strip.style.transition = `transform ${readMs}ms linear`;
			strip.style.transform = `translateY(${-distance}px)`;
			this.rotateTimer = setTimeout(() => {
				if (run !== this.rotation) return;
				strip.remove();
				if (loop) this.runCredits(box, pages, loop, done, indicator, run);
				else { this.rolling = false; done(); }
			}, readMs + pause);
		}, pause);
	},

	/**
	 * Shows that there is more text (rollIndicator): "dots" (● ○ ○), "count" (1/3),
	 * "progress" (a thin line in the alert's color that fills while a page is up),
	 * "edge" (a fade along the bottom edge while more is coming), "arrow" (▾ while
	 * more is coming), or "none". Several can be combined: "dots,progress".
	 */
	makeIndicator (box, count) {
		const kinds = String(this.config.rollIndicator || "none").split(/[\s,]+/).filter(Boolean);
		const alertEl = box.parentElement;
		alertEl.querySelectorAll(".roll-more").forEach((el) => el.remove());
		const want = (k) => kinds.includes(k);
		const bar = document.createElement("div");
		bar.className = "roll-more";
		const dots = document.createElement("span");
		dots.className = "roll-dots";
		const countEl = document.createElement("span");
		countEl.className = "roll-count";
		const arrow = document.createElement("span");
		arrow.className = "roll-arrow";
		arrow.textContent = "▾";
		const progress = document.createElement("div");
		progress.className = "roll-progress";
		const fill = document.createElement("div");
		progress.appendChild(fill);
		const many = count > 1;
		if (many && want("dots")) bar.appendChild(dots);
		if (many && want("count")) bar.appendChild(countEl);
		if (many && want("arrow")) bar.appendChild(arrow);
		if (bar.childNodes.length) box.after(bar);
		if (want("progress")) (bar.isConnected ? bar : box).after(progress);
		return {
			show: (i, ms) => {
				dots.textContent = Array.from({ length: count }, (_, k) => (k === i ? "●" : "○")).join(" ");
				countEl.textContent = `${i + 1}/${count}`;
				const more = i < count - 1;
				arrow.style.visibility = more ? "visible" : "hidden";
				box.classList.toggle("edge-fade", want("edge") && more);
				fill.style.transition = "none";
				fill.style.width = "0%";
				void fill.offsetWidth;
				fill.style.transition = `width ${ms}ms linear`;
				fill.style.width = "100%";
			}
		};
	},

	/** Splits text into pages that each fit rollLines lines of box, at word boundaries. */
	rollPages (box, text) {
		const probe = document.createElement("div");
		probe.className = "roll-page roll-probe";
		box.appendChild(probe);
		const lineHeight = parseFloat(getComputedStyle(probe).lineHeight) || parseFloat(getComputedStyle(probe).fontSize) * 1.25;
		const maxHeight = lineHeight * Math.max(1, this.config.rollLines) + 1;
		const height = Math.ceil(lineHeight * Math.max(1, this.config.rollLines));
		box.style.height = `${height}px`;
		box.style.setProperty("--noaa-roll-height", `${height}px`);
		box.style.setProperty("--noaa-roll-speed", `${this.config.rollSpeed}ms`);
		const pages = [];
		let page = [];
		for (const word of text.split(" ")) {
			probe.textContent = page.concat(word).join(" ");
			if (probe.scrollHeight > maxHeight && page.length) {
				pages.push(page.join(" "));
				page = [word];
			} else {
				page.push(word);
			}
		}
		if (page.length) pages.push(page.join(" "));
		probe.remove();
		return pages.length ? pages : [""];
	},

	/**
	 * One plain CSS animation from just past the right edge until the end of the
	 * text has left the left edge, at marqueeSpeed px/s, like the original module's
	 * marquee (which ran fine on a Pi), but over the whole text. The next alert
	 * comes up on the animation's own `animationend`. Loops when it's the only alert.
	 */
	runMarqueeCss (marquee, loop, done) {
		const run = this.rotation;
		const box = marquee.parentElement;
		const boxWidth = box.clientWidth;
		const textWidth = marquee.scrollWidth;
		if (!boxWidth || !textWidth) {
			// Not laid out yet (module hidden or still fading in): try again shortly.
			this.rotateTimer = setTimeout(() => {
				if (run === this.rotation) this.runMarqueeCss(marquee, loop, done);
			}, 1000);
			return;
		}
		const speed = Math.max(Number(this.config.marqueeSpeed) || 35, 1);
		const seconds = (boxWidth + textWidth) / speed;
		this.log(`CSS marquee: ${textWidth}px of text across ${boxWidth}px, about ${seconds.toFixed(1)}s`);
		marquee.style.setProperty("--noaa-from", `${boxWidth}px`);
		marquee.style.setProperty("--noaa-to", `${-textWidth}px`);
		marquee.style.setProperty("--noaa-duration", `${seconds.toFixed(2)}s`);
		marquee.style.setProperty("--noaa-iterations", loop ? "infinite" : "1");
		marquee.classList.remove("scrolling");
		void marquee.offsetWidth; // restart the animation from the beginning
		let finished = false;
		const finish = () => {
			if (finished || run !== this.rotation) return;
			finished = true;
			clearTimeout(this.rotateTimer);
			this.cancelMarquee();
			done();
		};
		const onEnd = (e) => {
			if (e.target === marquee) finish();
		};
		marquee.addEventListener("animationend", onEnd);
		this.cssMarquee = { el: marquee, onEnd };
		marquee.classList.add("scrolling");
		if (loop) return;
		// Guard against a page that has stopped drawing altogether: move on only after
		// the text hasn't moved at all for a whole pass. A slow page still moves it,
		// so a pass is never cut short.
		let lastPos = null;
		let stalledSince = performance.now();
		const watch = () => {
			if (finished || run !== this.rotation) return;
			const pos = marquee.getBoundingClientRect().left;
			if (pos !== lastPos) {
				lastPos = pos;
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

	runMarqueeJs (marquee, loop, done) {
		const run = this.rotation;
		const box = marquee.parentElement;
		const boxWidth = box.clientWidth;
		const textWidth = marquee.scrollWidth;
		if (!boxWidth || !textWidth) {
			// Not laid out yet (module hidden or still fading in): try again shortly.
			this.rotateTimer = setTimeout(() => {
				if (run === this.rotation) this.runMarqueeJs(marquee, loop, done);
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
			mode: this.rolling ? "roll" : (this.cssMarquee ? "css" : (this.marqueeFrame ? "js" : "idle")),
			marquee: mq ? {
				transform: getComputedStyle(mq).transform,
				text: mq.scrollWidth,
				box: mq.parentElement.clientWidth
			} : null,
			framesPerSecond: Math.round(frames / 30),
			codeVersion: "roll-3"
		});
	},

	suspend () {
		this.stopRotation();
	},

	resume () {
		this.startRotation();
	}
});
