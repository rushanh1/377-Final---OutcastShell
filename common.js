"use strict";
window.OS = (() => {
  const fallback = {
    name: "College Park, Maryland, USA",
    lat: 38.980666,
    lon: -76.9369189,
  };
  function readLocation() {
    try {
      const value = JSON.parse(localStorage.getItem("outcast-location"));
      if (
        value &&
        typeof value.name === "string" &&
        Number.isFinite(value.lat) &&
        Number.isFinite(value.lon) &&
        Math.abs(value.lat) <= 90 &&
        Math.abs(value.lon) <= 180
      )
        return value;
    } catch {
      /* Storage may be disabled in private browsing. */
    }
    return { ...fallback };
  }
  function saveLocation(value) {
    try {
      localStorage.setItem("outcast-location", JSON.stringify(value));
    } catch {}
  }
  async function api(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      credentials: "same-origin",
      signal: AbortSignal.timeout(15000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("The server returned an unreadable response. Try again.");
    }
    if (!response.ok)
      throw new Error(data.error || "This request could not be completed.");
    return data;
  }
  function status(id, message, error = false) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = message;
    el.classList.toggle("is-error", error);
  }
  function weather(code) {
    if (code === 0) return ["Clear sky", "☀"];
    if ([1, 2].includes(code)) return ["Partly cloudy", "◒"];
    if (code === 3) return ["Overcast", "☁"];
    if ([45, 48].includes(code)) return ["Fog", "≋"];
    if ([51, 53, 55, 56, 57].includes(code)) return ["Drizzle", "☂"];
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return ["Rain", "☂"];
    if ([71, 73, 75, 77, 85, 86].includes(code)) return ["Snow", "❄"];
    if ([95, 96, 99].includes(code)) return ["Thunderstorm", "ϟ"];
    return ["Conditions unavailable", "—"];
  }
  function number(value, unit = "", digits = 0) {
    return Number.isFinite(value) ? `${value.toFixed(digits)}${unit}` : "—";
  }
  // Forecast strings are wall-clock times at the selected place, not the browser's timezone.
  function clock(value) {
    if (!value) return "—";
    const match = /(?:T|^)(\d{2}):(\d{2})/.exec(value);
    if (!match) return "—";
    const h = Number(match[1]);
    return `${h % 12 || 12}:${match[2]} ${h >= 12 ? "PM" : "AM"}`;
  }
  function dateLabel(
    value,
    options = { weekday: "short", month: "short", day: "numeric" },
  ) {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: "UTC",
    }).format(new Date(value + "T12:00:00Z"));
  }
  function wallNow(timezone) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date())
        .map((p) => [p.type, p.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }
  function coordQuery(location) {
    return new URLSearchParams({ lat: location.lat, lon: location.lon });
  }
  function hourlyRows(data, indexes, target) {
    const body = document.getElementById(target);
    body.replaceChildren();
    for (const i of indexes) {
      const row = document.createElement("tr");
      for (const text of [
        clock(data.time[i]),
        number(data.temperature_2m[i], "°F"),
        number(data.precipitation_probability[i], "%"),
        number(data.wind_speed_10m[i], " mph", 1),
      ]) {
        const td = document.createElement("td");
        td.textContent = text;
        row.append(td);
      }
      body.append(row);
    }
  }
  function chart(canvasId, hours, indexes, previous) {
    if (previous) previous.destroy();
    if (typeof Chart !== "function") return null;
    return new Chart(document.getElementById(canvasId), {
      type: "line",
      data: {
        labels: indexes.map((i) => clock(hours.time[i])),
        datasets: [
          {
            label: "Temperature °F",
            data: indexes.map((i) => hours.temperature_2m[i]),
            borderColor: "#b9532a",
            backgroundColor: "#b9532a12",
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            borderWidth: 2,
            yAxisID: "temperature",
          },
          {
            label: "Rain chance %",
            data: indexes.map((i) => hours.precipitation_probability[i]),
            borderColor: "#4b735b",
            borderDash: [4, 4],
            tension: 0.3,
            pointRadius: 0,
            borderWidth: 2,
            yAxisID: "rain",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true,
              boxWidth: 10,
              font: { size: 11 },
              padding: 20,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxTicksLimit: 8, font: { size: 10 } },
          },
          temperature: {
            position: "left",
            grid: { color: "#d6dacb70" },
            title: { display: true, text: "°F" },
          },
          rain: {
            position: "right",
            min: 0,
            max: 100,
            grid: { drawOnChartArea: false },
            title: { display: true, text: "% rain" },
          },
        },
      },
    });
  }
  function setupSearch(onSelect) {
    const form = document.getElementById("location-form");
    const button = document.getElementById("search-button");
    const results = document.getElementById("location-results");
    let searchVersion = 0;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const version = ++searchVersion;
      button.disabled = true;
      results.hidden = true;
      status("search-status", "Finding your place…");
      try {
        const q = document.getElementById("location-query").value.trim();
        const data = await api("/api/locations?" + new URLSearchParams({ q }));
        if (version !== searchVersion) return;
        results.replaceChildren();
        for (const place of data.results) {
          const li = document.createElement("li"),
            option = document.createElement("button");
          option.type = "button";
          option.textContent = place.name;
          option.addEventListener("click", () => {
            saveLocation(place);
            document.getElementById("location-query").value = place.name;
            results.hidden = true;
            status("search-status", "Location selected.");
            onSelect(place);
          });
          li.append(option);
          results.append(li);
        }
        results.hidden = !data.results.length;
        status(
          "search-status",
          data.results.length
            ? "Choose your location below."
            : "No matches. Try adding a state or country.",
        );
      } catch (error) {
        status("search-status", error.message, true);
      } finally {
        if (version === searchVersion) button.disabled = false;
      }
    });
  }
  return {
    readLocation,
    saveLocation,
    api,
    status,
    weather,
    number,
    clock,
    dateLabel,
    wallNow,
    coordQuery,
    hourlyRows,
    chart,
    setupSearch,
  };
})();
