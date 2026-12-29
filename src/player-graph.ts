import type { History } from "./steam";

// Draws the graph view's picture: a Raycast detail can't lay out text and a chart itself, but it can show an SVG.

export type Range = "48h" | "7d";
const HOUR = 3_600_000;
const hoursIn = { "48h": 48, "7d": 168 };

const hourText = new Intl.DateTimeFormat([], { hour: "numeric" });
const compact = new Intl.NumberFormat([], { notation: "compact", maximumSignificantDigits: 4 });
const dayAndHour = (time: number) => new Date(time).toLocaleString([], { weekday: "short", hour: "numeric" });

// The 3 hours in a row (local time) with the most players on average, over every saved reading.
// Undefined until readings cover half the hours of the day; hours never seen (computer off) can't be picked.
// shortcut: every day counts the same, split weekdays from weekends if more than 7 days are ever kept.
export function peakHours(history: History) {
  const byHour = new Map<number, number[]>();
  for (const [time, count] of history) {
    const hour = new Date(time).getHours();
    byHour.set(hour, [...(byHour.get(hour) ?? []), count]);
  }
  if (byHour.size < 12) return undefined;
  const average = (hour: number) => {
    const counts = byHour.get(hour);
    return counts ? counts.reduce((a, b) => a + b, 0) / counts.length : NaN;
  };
  let best: { hours: number[]; total: number } | undefined;
  for (let h = 0; h < 24; h++) {
    const hours = [h, (h + 1) % 24, (h + 2) % 24];
    const total = hours.reduce((sum, hour) => sum + average(hour), 0);
    if (total > (best?.total ?? -1)) best = { hours, total };
  }
  if (!best) return undefined;
  const clock = (hour: number) => new Date(2000, 0, 1, hour);
  return {
    hours: best.hours,
    text: hourText.formatRange(clock(best.hours[0]), clock((best.hours[0] + 3) % 24)),
    hoursSeen: byHour.size,
    days: history.length / 144, // at one reading per 10 minutes
  };
}

// Up to 5 round numbers between low and high for the scale on the left.
function ticks(low: number, high: number) {
  const rough = (high - low) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough) ?? rough);
  const result = [];
  for (let t = Math.ceil(low / step) * step; t <= high; t += step) result.push(t);
  return result;
}

// Raycast crops wider pictures instead of shrinking them; this fits the detail side of its default window.
const WIDTH = 420;
const HEIGHT = 316;
const plot = { left: 46, right: WIDTH - 8, top: 122, bottom: HEIGHT - 20 };

const colors = {
  dark: { text: "#EFEFEF", dim: "#A3A3A3", grid: "#FFFFFF", line: "#2FBF5B", gold: "#D4AF37" },
  light: { text: "#191919", dim: "#5C5C5C", grid: "#000000", line: "#008A17", gold: "#8A6A00" },
};

// `count` is the live count, "…" stands in while it loads.
export function playerGraph(
  history: History,
  count: number | undefined,
  options: { range: Range; appearance: "dark" | "light"; isLoading?: boolean; now?: number },
) {
  const { range, appearance, isLoading, now = Date.now() } = options;
  const c = colors[appearance];
  const start = now - hoursIn[range] * HOUR;
  const readings = history.filter(([time]) => time >= start && time <= now);
  // Without saved readings the live count alone is no graph; it's still shown above it.
  if (count !== undefined && readings.length) readings.push([now, count]);
  const peak = peakHours(history);
  const isPeakNow = peak?.hours.includes(new Date(now).getHours()) ?? false;

  const text = (x: number, y: number, value: string, size: number, fill = c.dim, extra = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${value}</text>`;
  const pulse = (attribute: string, values: string) =>
    `<animate attributeName="${attribute}" values="${values}" dur="2.4s" repeatCount="indefinite"/>`;
  const svg: string[] = [];

  // Peak hours, lit up while it is that time of day.
  const early = peak && peak.days < 3;
  const notes = peak
    ? [
        `${early ? "Early guess" : "Based on"}: ${peak.days.toFixed(1)} days saved`,
        peak.hoursSeen < 24 ? `${peak.hoursSeen} of 24 hours seen so far` : "On an average day",
      ]
    : ["Needs readings from 12", "different hours of the day"];
  if (isPeakNow)
    svg.push(
      `<rect x="3" y="3" width="152" height="82" rx="10" fill="none" stroke="${c.gold}" stroke-width="5" opacity="0.35">${pulse("opacity", "0.1;0.6;0.1")}</rect>`,
    );
  svg.push(
    `<rect x="3" y="3" width="152" height="82" rx="10" fill="${isPeakNow ? c.gold : c.grid}" fill-opacity="${isPeakNow ? 0.2 : 0.06}" stroke="${isPeakNow ? c.gold : "none"}" stroke-width="1.5"/>`,
    text(
      14,
      22,
      isPeakNow ? "Peak time right now" : "Peak time of day",
      11,
      isPeakNow ? c.gold : c.dim,
      'font-weight="600"',
    ),
    text(14, 45, peak?.text ?? "Not known yet", 17, c.text, 'font-weight="700"'),
    text(14, 62, notes[0], 10),
    text(14, 75, notes[1], 10),
  );

  const highest = readings.reduce<History[number] | undefined>((a, b) => (a && a[1] >= b[1] ? a : b), undefined);
  const lowest = readings.reduce<History[number] | undefined>((a, b) => (a && a[1] <= b[1] ? a : b), undefined);
  const current = count?.toLocaleString() ?? (isLoading ? "…" : "n/a");
  svg.push(
    text(168, 22, "Current players", 11, c.dim, 'font-weight="600"'),
    text(168, 45, current, 21, c.text, 'font-weight="700"'),
    text(168, 65, `Peak in ${range}`, 10),
    text(168, 80, highest?.[1].toLocaleString() ?? "n/a", 13, c.gold, 'font-weight="700"'),
  );
  if (highest && lowest) {
    const average = readings.reduce((sum, [, n]) => sum + n, 0) / readings.length;
    const change = average && count !== undefined ? Math.round((count / average - 1) * 100) : undefined;
    svg.push(`<path d="M302 6V84" stroke="${c.grid}" stroke-opacity="0.15"/>`);
    [
      ["Peak was", dayAndHour(highest[0])],
      ["Low", lowest[1].toLocaleString()],
      ["Average", Math.round(average).toLocaleString()],
      ["Now vs avg", change === undefined ? "n/a" : `${change > 0 ? "+" : ""}${change}%`],
    ].forEach(([label, value], i) => {
      svg.push(
        text(312, 22 + i * 19, label, 10),
        text(plot.right, 22 + i * 19, value, 10, c.text, 'text-anchor="end" font-weight="600"'),
      );
    });
  }

  const since = readings[0] && readings[0][0] - start > HOUR ? `, saved since ${dayAndHour(readings[0][0])}` : "";
  svg.push(text(3, 108, `Last ${range === "48h" ? "48 hours" : "7 days"}${since}`, 11, c.dim, 'font-weight="600"'));

  if (!highest || !lowest) {
    svg.push(
      text(WIDTH / 2, 205, "No readings saved yet", 14, c.text, 'text-anchor="middle" font-weight="600"'),
      text(
        WIDTH / 2,
        224,
        "Record Player Counts saves one every 10 minutes once it's on",
        11,
        c.dim,
        'text-anchor="middle"',
      ),
    );
  } else {
    const pad = Math.max((highest[1] - lowest[1]) * 0.08, highest[1] * 0.005, 1);
    const [low, high] = [Math.max(0, lowest[1] - pad), highest[1] + pad];
    const x = (time: number) => +(plot.left + ((time - start) / (now - start)) * (plot.right - plot.left)).toFixed(1);
    const y = (n: number) => +(plot.bottom - ((n - low) / (high - low)) * (plot.bottom - plot.top)).toFixed(1);

    if (peak)
      svg.push(
        `<rect x="${plot.right - 70}" y="100" width="9" height="9" rx="2" fill="${c.gold}" fill-opacity="0.35"/>`,
        text(plot.right, 108, "Peak hours", 10, c.dim, 'text-anchor="end"'),
      );
    // Walks the range hour by hour in local time, for the peak-hour bands and the time labels.
    const hour = new Date(start);
    hour.setMinutes(0, 0, 0);
    for (; hour.getTime() < now; hour.setTime(hour.getTime() + HOUR)) {
      const [from, to] = [Math.max(plot.left, x(hour.getTime())), Math.min(plot.right, x(hour.getTime() + HOUR))];
      const h = hour.getHours();
      if (peak?.hours.includes(h))
        svg.push(
          `<rect x="${from}" y="${plot.top}" width="${(to - from).toFixed(1)}" height="${plot.bottom - plot.top}" fill="${c.gold}" fill-opacity="0.13" shape-rendering="crispEdges"/>`,
        );
      if (h % (range === "48h" ? 12 : 24) === 0 && from > plot.left + 12 && from < plot.right - 12)
        svg.push(
          `<path d="M${from} ${plot.top}V${plot.bottom}" stroke="${c.grid}" stroke-opacity="0.08"/>`,
          text(
            from,
            HEIGHT - 5,
            h ? hourText.format(hour) : hour.toLocaleDateString([], { weekday: "short" }),
            10,
            c.dim,
            'text-anchor="middle"',
          ),
        );
    }
    for (const tick of ticks(low, high))
      svg.push(
        `<path d="M${plot.left} ${y(tick)}H${plot.right}" stroke="${c.grid}" stroke-opacity="0.12"/>`,
        text(plot.left - 6, y(tick) + 3.5, compact.format(tick), 10, c.dim, 'text-anchor="end"'),
      );
    // The line breaks where over 30 minutes of readings are missing (computer off or asleep) instead of guessing.
    // "h0" makes a lone reading show as a dot.
    const line = readings
      .map(([time, n], i) =>
        i && time - readings[i - 1][0] <= HOUR / 2 ? `L${x(time)} ${y(n)}` : `M${x(time)} ${y(n)}h0`,
      )
      .join("");
    svg.push(
      `<path d="${line}" fill="none" stroke="${c.line}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<circle cx="${x(highest[0])}" cy="${y(highest[1])}" r="4" fill="${c.gold}"/>`,
    );
    if (count !== undefined) {
      const dot = isPeakNow ? c.gold : c.line;
      if (isPeakNow)
        svg.push(
          `<circle cx="${plot.right}" cy="${y(count)}" r="7" fill="${dot}" opacity="0.35">${pulse("r", "4;8;4")}</circle>`,
        );
      svg.push(`<circle cx="${plot.right}" cy="${y(count)}" r="4" fill="${dot}"/>`);
    }
  }

  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Inter, 'Segoe UI', -apple-system, sans-serif">${svg.join("")}</svg>`;
  const summary = `Current players ${current}, peak in ${range} ${highest?.[1].toLocaleString() ?? "n/a"}, peak time of day ${peak?.text ?? "not known yet"}`;
  return { picture, markdown: `![${summary}](data:image/svg+xml;base64,${Buffer.from(picture).toString("base64")})` };
}
