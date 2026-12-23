"use strict";
let weatherChart,
  requestVersion = 0;
async function loadWeather(location) {
  const version = ++requestVersion;
  OS.status("weather-status", "Checking the forecast…");
  document.getElementById("weather-content").hidden = true;
  try {
    const data = await OS.api("/api/weather?" + OS.coordQuery(location));
    if (version !== requestVersion) return;
    document.getElementById("weather-location").textContent = location.name
      .split(",")
      .slice(0, 2)
      .join(",");
    const updated = new Intl.DateTimeFormat("en-US", {
      timeZone: data.timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(data.fetched_at));
    document.getElementById("weather-updated").textContent =
      `Forecast retrieved ${updated} · ${data.timezone.replaceAll("_", " ")} · refresh for updates`;
    const [description, icon] = OS.weather(data.current.weather_code);
    for (const [id, value] of Object.entries({
      "current-time": OS.clock(data.current.time),
      "current-temp": OS.number(data.current.temperature_2m, "°"),
      "current-icon": icon,
      "current-description": description,
      "current-feels":
        "Feels like " + OS.number(data.current.apparent_temperature, "°F"),
      "current-wind": OS.number(data.current.wind_speed_10m, " mph", 1),
      "current-humidity": OS.number(data.current.relative_humidity_2m, "%"),
    }))
      document.getElementById(id).textContent = value;
    const rows = document.getElementById("daily-rows");
    rows.replaceChildren();
    data.daily.time.forEach((day, i) => {
      const row = document.createElement("tr");
      const [label, symbol] = OS.weather(data.daily.weather_code[i]);
      const values = [
        OS.dateLabel(day, {
          weekday: "short",
          month: "numeric",
          day: "numeric",
        }),
        label,
        `${OS.number(data.daily.temperature_2m_max[i], "°")} / ${OS.number(data.daily.temperature_2m_min[i], "°")}`,
        OS.number(data.daily.precipitation_probability_max[i], "%"),
      ];
      values.forEach((value, col) => {
        const td = document.createElement("td");
        if (col === 1) {
          const span = document.createElement("span");
          span.className = "daily-icon";
          span.textContent = symbol;
          span.setAttribute("aria-hidden", "true");
          td.append(span);
        }
        td.append(document.createTextNode(value));
        row.append(td);
      });
      rows.append(row);
    });
    const now = OS.wallNow(data.timezone);
    const indexes = data.hourly.time
      .map((_, i) => i)
      .filter((i) => data.hourly.time[i] >= now.slice(0, 13) + ":00")
      .slice(0, 24);
    document.getElementById("weather-content").hidden = false;
    weatherChart = OS.chart("home-chart", data.hourly, indexes, weatherChart);
    OS.hourlyRows(data.hourly, indexes, "hourly-rows");
    OS.status("weather-status", "");
    if (typeof Chart !== "function")
      OS.status(
        "weather-status",
        "The chart could not load. The forecast tables are still available.",
        true,
      );
  } catch (error) {
    if (version === requestVersion)
      OS.status(
        "weather-status",
        error.message + " Search again or refresh to retry.",
        true,
      );
  }
}
OS.setupSearch(loadWeather);
loadWeather(OS.readLocation());
