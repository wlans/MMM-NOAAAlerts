/* MMM-NOAAAlerts colors.
 * EVENT: the National Weather Service's own hazard colors, as used on the
 * weather.gov warnings map (https://www.weather.gov/help-map).
 * SEVERITY: fallback for events not listed, by the CAP severity NOAA sends
 * (Extreme, Severe, Moderate, Minor, Unknown).
 * Loaded by the module (and by examples/index.html) as a plain script.
 */
var NOAAAlertColors = (function () {
	const EVENT = {
		"Tsunami Warning": "#FD6347",
		"Tornado Warning": "#FF0000",
		"Extreme Wind Warning": "#FF8C00",
		"Severe Thunderstorm Warning": "#FFA500",
		"Flash Flood Warning": "#8B0000",
		"Flash Flood Statement": "#8B0000",
		"Severe Weather Statement": "#00FFFF",
		"Shelter In Place Warning": "#FA8072",
		"Evacuation Immediate": "#7FFF00",
		"Civil Danger Warning": "#FFB6C1",
		"Storm Surge Warning": "#B524F7",
		"Hurricane Warning": "#DC143C",
		"Hurricane Force Wind Warning": "#CD5C5C",
		"Typhoon Warning": "#DC143C",
		"Special Marine Warning": "#FFA500",
		"Blizzard Warning": "#FF4500",
		"Snow Squall Warning": "#C71585",
		"Ice Storm Warning": "#8B008B",
		"Winter Storm Warning": "#FF69B4",
		"High Wind Warning": "#DAA520",
		"Tropical Storm Warning": "#B22222",
		"Storm Warning": "#9400D3",
		"Tsunami Advisory": "#D2691E",
		"Avalanche Warning": "#1E90FF",
		"Earthquake Warning": "#8B4513",
		"Volcano Warning": "#2F4F4F",
		"Ashfall Warning": "#A9A9A9",
		"Coastal Flood Warning": "#228B22",
		"Lakeshore Flood Warning": "#228B22",
		"Flood Warning": "#00FF00",
		"High Surf Warning": "#228B22",
		"Dust Storm Warning": "#FFE4C4",
		"Blowing Dust Warning": "#FFE4C4",
		"Lake Effect Snow Warning": "#008B8B",
		"Excessive Heat Warning": "#C71585",
		"Extreme Heat Warning": "#C71585",
		"Tornado Watch": "#FFFF00",
		"Severe Thunderstorm Watch": "#DB7093",
		"Flash Flood Watch": "#2E8B57",
		"Gale Warning": "#DDA0DD",
		"Flood Statement": "#00FF00",
		"Wind Chill Warning": "#B0C4DE",
		"Extreme Cold Warning": "#0000FF",
		"Hard Freeze Warning": "#9400D3",
		"Freeze Warning": "#483D8B",
		"Red Flag Warning": "#FF1493",
		"Storm Surge Watch": "#DB7FF7",
		"Hurricane Watch": "#FF00FF",
		"Hurricane Force Wind Watch": "#9932CC",
		"Typhoon Watch": "#FF00FF",
		"Tropical Storm Watch": "#F08080",
		"Storm Watch": "#FFE4B5",
		"Hurricane Local Statement": "#FFE4B5",
		"Typhoon Local Statement": "#FFE4B5",
		"Tropical Storm Local Statement": "#FFE4B5",
		"Tropical Depression Local Statement": "#FFE4B5",
		"Avalanche Advisory": "#CD853F",
		"Winter Weather Advisory": "#7B68EE",
		"Wind Chill Advisory": "#AFEEEE",
		"Cold Weather Advisory": "#AFEEEE",
		"Heat Advisory": "#FF7F50",
		"Urban and Small Stream Flood Advisory": "#00FF7F",
		"Small Stream Flood Advisory": "#00FF7F",
		"Arroyo and Small Stream Flood Advisory": "#00FF7F",
		"Flood Advisory": "#00FF7F",
		"Hydrologic Advisory": "#00FF7F",
		"Lakeshore Flood Advisory": "#7CFC00",
		"Coastal Flood Advisory": "#7CFC00",
		"High Surf Advisory": "#BA55D3",
		"Heavy Freezing Spray Warning": "#00BFFF",
		"Dense Fog Advisory": "#708090",
		"Dense Smoke Advisory": "#F0E68C",
		"Small Craft Advisory": "#D8BFD8",
		"Brisk Wind Advisory": "#D8BFD8",
		"Hazardous Seas Warning": "#D8BFD8",
		"Dust Advisory": "#BDB76B",
		"Blowing Dust Advisory": "#BDB76B",
		"Lake Wind Advisory": "#D2B48C",
		"Wind Advisory": "#D2B48C",
		"Frost Advisory": "#6495ED",
		"Ashfall Advisory": "#696969",
		"Freezing Fog Advisory": "#008080",
		"Freezing Spray Advisory": "#00BFFF",
		"Low Water Advisory": "#A52A2A",
		"Local Area Emergency": "#C0C0C0",
		"Avalanche Watch": "#F4A460",
		"Blizzard Watch": "#ADFF2F",
		"Rip Current Statement": "#40E0D0",
		"Beach Hazards Statement": "#40E0D0",
		"Gale Watch": "#FFC0CB",
		"Winter Storm Watch": "#4682B4",
		"Hazardous Seas Watch": "#483D8B",
		"Heavy Freezing Spray Watch": "#BC8F8F",
		"Coastal Flood Watch": "#66CDAA",
		"Lakeshore Flood Watch": "#66CDAA",
		"Flood Watch": "#2E8B57",
		"High Wind Watch": "#B8860B",
		"Excessive Heat Watch": "#800000",
		"Extreme Heat Watch": "#800000",
		"Extreme Cold Watch": "#5F9EA0",
		"Wind Chill Watch": "#5F9EA0",
		"Lake Effect Snow Watch": "#87CEFA",
		"Hard Freeze Watch": "#4169E1",
		"Freeze Watch": "#00FFFF",
		"Fire Weather Watch": "#FFDEAD",
		"Extreme Fire Danger": "#E9967A",
		"911 Telephone Outage": "#C0C0C0",
		"Coastal Flood Statement": "#6B8E23",
		"Lakeshore Flood Statement": "#6B8E23",
		"Special Weather Statement": "#FFE4B5",
		"Marine Weather Statement": "#FFDAB9",
		"Air Quality Alert": "#808080",
		"Air Stagnation Advisory": "#808080",
		"Hazardous Weather Outlook": "#EEE8AA",
		"Hydrologic Outlook": "#90EE90",
		"Short Term Forecast": "#98FB98",
		"Administrative Message": "#C0C0C0",
		"Test": "#F0FFFF",
		"Child Abduction Emergency": "#FFFFFF",
		"Blue Alert": "#FFFFFF"
	};

	const SEVERITY = {
		Extreme: "#FF00FF",
		Severe: "#FF0000",
		Moderate: "#FFA500",
		Minor: "#FFFF00",
		Unknown: "#CCCCCC"
	};

	/* Some NWS colors (dark blue, dark purple, dark grey) are hard to read on
	 * a black mirror. Mix such a color with white until it is light enough. */
	function readable (hex, minLuminance) {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
		if (!m || !minLuminance) return hex;
		let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
		const lum = (R, G, B) => {
			const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
			return 0.2126 * f(R) + 0.7152 * f(G) + 0.0722 * f(B);
		};
		for (let t = 0; t <= 1 && lum(r, g, b) < minLuminance; t += 0.05) {
			[r, g, b] = [r, g, b].map((c) => Math.round(c + (255 - c) * 0.05));
		}
		return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
	}

	/**
	 * The color for one alert.
	 * @param {object} alert {event, severity}
	 * @param {object} config colorBy ("event" | "severity" | "none"), eventColors,
	 *   severityColors (overrides), minLuminance (0 turns lightening off)
	 * @returns {string|null} a CSS color, or null for no color
	 */
	function colorFor (alert, config = {}) {
		const colorBy = config.colorBy || "event";
		if (colorBy === "none") return null;
		const sev = Object.assign({}, SEVERITY, config.severityColors);
		const ev = Object.assign({}, EVENT, config.eventColors);
		let color = null;
		if (colorBy === "event" && alert.event) {
			color = ev[alert.event] || ev[String(alert.event).replace(/\s+/g, " ").trim()] || null;
		}
		if (!color) color = sev[alert.severity] || sev.Unknown;
		const min = config.minLuminance === undefined ? 0.12 : config.minLuminance;
		return readable(color, min);
	}

	return { EVENT, SEVERITY, colorFor, readable };
}());

if (typeof module !== "undefined") module.exports = NOAAAlertColors;
