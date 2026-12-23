"use strict";
let locationChoice = OS.readLocation(),
  forecast = null,
  daylight = null,
  datePicker = null,
  plannerChart = null;
let loadVersion = 0,
  daylightVersion = 0,
  plansVersion = 0;
let isSaving = false;
const el = (id) => document.getElementById(id);
const dateInput = el("plan-date");
// Keep long-open tabs from saving a start time that has already passed.
setInterval(() => {
  if (forecast) {
    windows();
    selectionSummary();
  }
}, 60000);
function chosenDate() {
  return dateInput.value;
}
function validFuture() {
  if (!forecast || !forecast.daily.time.includes(chosenDate())) return false;
  const start = `${chosenDate()}T${el("start-time").value}`;
  return start > OS.wallNow(forecast.timezone);
}
function syncSave() {
  el("save-plan").disabled = isSaving || !validFuture();
}
function selectionSummary() {
  if (!forecast) return;
  const time = el("start-time").value;
  const start = `${chosenDate()}T${time}`;
  const index = forecast.hourly.time.findIndex(
    (t) => t === start.slice(0, 13) + ":00",
  );
  el("selected-summary").textContent =
    index < 0
      ? "Choose a time covered by the forecast."
      : `${el("activity").value} at ${OS.clock(time)} · ${OS.number(forecast.hourly.temperature_2m[index], "°F")} · ${OS.number(forecast.hourly.precipitation_probability[index], "% rain chance")}. Times in ${forecast.timezone.replaceAll("_", " ")}.`;
  if (!validFuture())
    el("selected-summary").textContent += " Choose a future time to save.";
  syncSave();
}
function windows() {
  const list = el("suggested-windows");
  list.replaceChildren();
  if (!forecast) return;
  const day = chosenDate(),
    duration = Number(el("duration").value),
    maxRain = Number(el("rain-limit").value);
  const onlyDay = el("daylight-only").checked;
  if (onlyDay && !daylight) {
    OS.status(
      "windows-status",
      "Daylight data is needed for daylight-only suggestions. You can turn that preference off.",
    );
    return;
  }
  const min = OS.wallNow(forecast.timezone);
  const candidates = [];
  // Compare local wall-clock strings; do not parse them in the user's browser timezone.
  const sunrise = daylight?.sunrise?.slice(0, 16),
    sunset = daylight?.sunset?.slice(0, 16);
  const count = Math.ceil(duration / 60);
  forecast.hourly.time.forEach((start, i) => {
    if (
      !start.startsWith(day) ||
      start <= min ||
      i + count > forecast.hourly.time.length
    )
      return;
    const end = new Date(Date.parse(start + "Z") + duration * 60000)
      .toISOString()
      .slice(0, 16);
    if (onlyDay && (!sunrise || !sunset || start < sunrise || end > sunset))
      return;
    const segment = Array.from({ length: count }, (_, j) => i + j);
    if (
      !segment.every(
        (j) =>
          Number.isFinite(forecast.hourly.precipitation_probability[j]) &&
          forecast.hourly.precipitation_probability[j] <= maxRain &&
          Number.isFinite(forecast.hourly.wind_speed_10m[j]) &&
          forecast.hourly.wind_speed_10m[j] < 20 &&
          Number.isFinite(forecast.hourly.temperature_2m[j]) &&
          forecast.hourly.temperature_2m[j] >= 40 &&
          forecast.hourly.temperature_2m[j] <= 90 &&
          ![95, 96, 99].includes(forecast.hourly.weather_code[j]),
      )
    )
      return;
    candidates.push({
      i,
      start,
      end,
      rain: Math.max(
        ...segment.map((j) => forecast.hourly.precipitation_probability[j]),
      ),
      score:
        segment.reduce(
          (sum, j) =>
            sum +
            forecast.hourly.precipitation_probability[j] +
            Math.abs(68 - forecast.hourly.temperature_2m[j]),
          0,
        ) / count,
    });
  });
  const picks = candidates
    .sort((a, b) => a.score - b.score || a.start.localeCompare(b.start))
    .slice(0, 3)
    .sort((a, b) => a.start.localeCompare(b.start));
  OS.status(
    "windows-status",
    picks.length
      ? `Matching starts for your ${duration}-minute activity. Select one below.`
      : "No hours match all these preferences. Try another day, a shorter activity, or a higher rain limit.",
  );
  for (const item of picks) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "window-button";
    button.setAttribute(
      "aria-pressed",
      String(el("start-time").value === item.start.slice(11)),
    );
    const title = document.createElement("strong");
    title.textContent = OS.clock(item.start);
    const temp = document.createElement("span");
    temp.textContent =
      OS.number(forecast.hourly.temperature_2m[item.i], "°F") +
      " · up to " +
      item.rain +
      "% rain";
    const end = document.createElement("span");
    end.textContent = "Until " + OS.clock(item.end);
    button.append(title, temp, end);
    button.addEventListener("click", () => {
      el("start-time").value = item.start.slice(11);
      windows();
      selectionSummary();
    });
    list.append(button);
  }
}
async function updateDate() {
  const version = ++daylightVersion;
  daylight = null;
  for (const id of ["sunrise", "sunset", "day-length"])
    el(id).textContent = "—";
  if (!forecast || !forecast.daily.time.includes(chosenDate())) {
    OS.status("planner-status", "Choose a date in the current forecast.", true);
    syncSave();
    return;
  }
  OS.status("planner-status", "");
  const indexes = forecast.hourly.time
    .map((_, i) => i)
    .filter((i) => forecast.hourly.time[i].startsWith(chosenDate()));
  plannerChart = OS.chart(
    "planner-chart",
    forecast.hourly,
    indexes,
    plannerChart,
  );
  OS.hourlyRows(forecast.hourly, indexes, "planner-hourly-rows");
  if (typeof Chart !== "function")
    OS.status(
      "planner-status",
      "Chart unavailable. Expand the hourly table to compare the data.",
      true,
    );
  windows();
  selectionSummary();
  OS.status("daylight-status", "Checking daylight…");
  try {
    const query = OS.coordQuery(locationChoice);
    query.set("date", chosenDate());
    const result = await OS.api("/api/daylight?" + query);
    if (version !== daylightVersion) return;
    daylight = result;
    el("sunrise").textContent = OS.clock(result.sunrise);
    el("sunset").textContent = OS.clock(result.sunset);
    el("day-length").textContent = Number.isFinite(result.day_length)
      ? `${Math.floor(result.day_length / 3600)}h ${Math.floor((result.day_length % 3600) / 60)}m`
      : "—";
    OS.status(
      "daylight-status",
      result.sunrise && result.sunset
        ? ""
        : "Sunrise or sunset does not occur on this date at this location.",
    );
  } catch (error) {
    if (version === daylightVersion)
      OS.status("daylight-status", error.message, true);
  }
  if (version === daylightVersion) windows();
}
async function loadForecast(place) {
  const version = ++loadVersion;
  ++daylightVersion;
  locationChoice = place;
  forecast = null;
  daylight = null;
  syncSave();
  el("suggested-windows").replaceChildren();
  el("planner-hourly-rows").replaceChildren();
  el("selected-summary").textContent = "";
  OS.status("windows-status", "Loading the new forecast…");
  OS.status("daylight-status", "");
  for (const id of ["sunrise", "sunset", "day-length"])
    el(id).textContent = "—";
  if (plannerChart) {
    plannerChart.destroy();
    plannerChart = null;
  }
  el("planner-location").textContent = place.name;
  OS.status("planner-status", "Checking the forecast…");
  try {
    const data = await OS.api("/api/weather?" + OS.coordQuery(place));
    if (version !== loadVersion) return;
    forecast = data;
    const today = OS.wallNow(data.timezone).slice(0, 10);
    const days = data.daily.time.filter((day) => day >= today);
    if (!days.length)
      throw new Error("The forecast is out of date. Refresh to try again.");
    const day = days.includes(chosenDate()) ? chosenDate() : days[0];
    if (datePicker) {
      datePicker.destroy();
      datePicker = null;
    }
    dateInput.type = "date";
    dateInput.min = days[0];
    dateInput.max = days.at(-1);
    dateInput.value = day;
    if (typeof flatpickr === "function")
      datePicker = flatpickr(dateInput, {
        dateFormat: "Y-m-d",
        minDate: days[0],
        maxDate: days.at(-1),
        defaultDate: day,
        disableMobile: true,
        allowInput: false,
      });
    await updateDate();
  } catch (error) {
    if (version === loadVersion) {
      forecast = null;
      syncSave();
      OS.status("planner-status", error.message, true);
      OS.status("windows-status", "Search again or refresh to retry.");
    }
  }
}
dateInput.addEventListener("change", updateDate);
for (const id of [
  "duration",
  "rain-limit",
  "daylight-only",
  "activity",
  "start-time",
])
  el(id).addEventListener("change", () => {
    windows();
    selectionSummary();
  });
el("plan-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!validFuture() || isSaving) return;
  isSaving = true;
  syncSave();
  OS.status("save-status", "Saving your plan…");
  try {
    await OS.api("/api/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...locationChoice,
        location: locationChoice.name.slice(0, 200),
        activity: el("activity").value,
        date: chosenDate(),
        time: el("start-time").value,
        duration: Number(el("duration").value),
        timezone: forecast.timezone,
        notes: el("notes").value,
      }),
    });
    OS.status("save-status", "Plan saved. You can find it below.");
    await loadPlans();
  } catch (error) {
    OS.status("save-status", error.message, true);
  } finally {
    isSaving = false;
    syncSave();
  }
});
async function loadPlans() {
  const version = ++plansVersion;
  el("refresh-plans").disabled = true;
  OS.status("plans-status", "Loading saved plans…");
  try {
    const { plans } = await OS.api("/api/plans");
    if (version !== plansVersion) return;
    const cards = el("saved-plans");
    cards.replaceChildren();
    OS.status(
      "plans-status",
      plans.length ? "" : "No saved plans yet. Use the form above to add one.",
    );
    for (const plan of plans) {
      const card = document.createElement("article");
      card.className = "saved-card";
      const date = document.createElement("span");
      date.className = "note-number";
      date.textContent = OS.dateLabel(plan.plan_date);
      const title = document.createElement("h3");
      title.textContent = plan.activity;
      const place = document.createElement("p");
      place.className = "saved-location";
      place.textContent = plan.location;
      const time = document.createElement("p");
      time.textContent = `${OS.clock(plan.start_time)} · ${plan.duration} minutes`;
      const zone = document.createElement("p");
      zone.className = "small muted";
      zone.textContent = plan.timezone.replaceAll("_", " ");
      card.append(date, title, place, time, zone);
      if (plan.notes) {
        const note = document.createElement("p");
        note.className = "saved-note";
        note.textContent = plan.notes;
        card.append(note);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "text-button";
      remove.textContent = "Remove";
      remove.setAttribute(
        "aria-label",
        `Remove ${plan.activity} on ${plan.plan_date}`,
      );
      remove.addEventListener("click", async () => {
        if (!window.confirm("Remove this saved plan?")) return;
        remove.disabled = true;
        try {
          await OS.api("/api/plans/" + plan.id, { method: "DELETE" });
          await loadPlans();
        } catch (error) {
          remove.disabled = false;
          OS.status("plans-status", error.message, true);
        }
      });
      card.append(remove);
      cards.append(card);
    }
  } catch (error) {
    if (version === plansVersion)
      OS.status("plans-status", error.message, true);
  } finally {
    if (version === plansVersion) el("refresh-plans").disabled = false;
  }
}
el("refresh-plans").addEventListener("click", loadPlans);
OS.setupSearch(loadForecast);
loadForecast(locationChoice);
loadPlans();
