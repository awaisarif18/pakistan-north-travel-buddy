"""Open-Meteo current weather, 7-day forecast and month averages. Keyless; failures return None."""

import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from statistics import mean
from zoneinfo import ZoneInfo

import live_data

FORECAST = "https://api.open-meteo.com/v1/forecast"
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
PAKISTAN_TZ = ZoneInfo("Asia/Karachi")
MAX_ELEVATION_M = 5000  # Khunjerab Pass (4,700 m) still gets weather; geocoded summits (Haramosh, 7,338 m) do not.
WMO = {0: ("Clear", "☀️"), 1: ("Mostly clear", "🌤️"), 2: ("Partly cloudy", "⛅"), 3: ("Overcast", "☁️"),
       45: ("Fog", "🌫️"), 48: ("Freezing fog", "🌫️"), 51: ("Light drizzle", "🌦️"), 53: ("Drizzle", "🌦️"),
       55: ("Heavy drizzle", "🌧️"), 56: ("Freezing drizzle", "🌧️"), 57: ("Freezing drizzle", "🌧️"),
       61: ("Light rain", "🌦️"), 63: ("Rain", "🌧️"), 65: ("Heavy rain", "🌧️"), 66: ("Freezing rain", "🌧️"),
       67: ("Freezing rain", "🌧️"), 71: ("Light snow", "🌨️"), 73: ("Snow", "🌨️"), 75: ("Heavy snow", "❄️"),
       77: ("Snow grains", "🌨️"), 80: ("Rain showers", "🌦️"), 81: ("Rain showers", "🌧️"),
       82: ("Violent rain showers", "⛈️"), 85: ("Snow showers", "🌨️"), 86: ("Heavy snow showers", "❄️"),
       95: ("Thunderstorm", "⛈️"), 96: ("Thunderstorm with hail", "⛈️"), 99: ("Thunderstorm with hail", "⛈️")}


def describe(code):
    return WMO.get(code, ("Unknown", "🌡️"))


def forecast(place):
    data = live_data.fetch(FORECAST, {
        "latitude": place["lat"], "longitude": place["lon"], "timezone": "auto", "forecast_days": 7,
        "current": "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    }, ttl=15 * live_data.MINUTE)
    try:
        if (data or {}).get("elevation", 0) > MAX_ELEVATION_M:
            return None  # A summit, not a place people stay: its -40 °C air would mislead a trip plan.
        current, daily = data["current"], data["daily"]
        days = [{"date": daily["time"][i], "code": daily["weather_code"][i],
                 "max": daily["temperature_2m_max"][i], "min": daily["temperature_2m_min"][i],
                 "rain_chance": daily["precipitation_probability_max"][i]} for i in range(len(daily["time"]))]
        return {"kind": "forecast", "place": place["name"], "time": current["time"],
                "elevation": data.get("elevation"),
                "current": {"temp": current["temperature_2m"], "feels": current["apparent_temperature"],
                            "code": current["weather_code"], "wind": current["wind_speed_10m"],
                            "precipitation": current["precipitation"]},
                "days": days, "sunrise": daily["sunrise"][0][-5:], "sunset": daily["sunset"][0][-5:]}
    except (TypeError, KeyError, IndexError):
        return None


def month_normals(place, month, *, years=5, today=None):
    """Average daily high/low for the month over recent complete years (Open-Meteo archive).

    Temperatures only: reanalysis precipitation is unreliable in these valleys (ERA5 gave Hunza 115 mm for
    July 2025 against a station climate of roughly 10 mm), so rain and snow day counts are not shown.
    """
    number = list(calendar.month_name).index(month)
    today = today or datetime.now(PAKISTAN_TZ).date()
    last = today.year - 1 if number >= today.month else today.year
    spans = [(date(year, number, 1), date(year, number, calendar.monthrange(year, number)[1]))
             for year in range(last - years + 1, last + 1)]
    with ThreadPoolExecutor(max_workers=years) as pool:
        results = list(pool.map(lambda span: live_data.fetch(ARCHIVE, {
            "latitude": place["lat"], "longitude": place["lon"], "timezone": "auto",
            "start_date": span[0].isoformat(), "end_date": span[1].isoformat(),
            "daily": "temperature_2m_max,temperature_2m_min"}, ttl=30 * live_data.DAY), spans))
    try:
        highs = [v for data in results for v in data["daily"]["temperature_2m_max"] if v is not None]
        lows = [v for data in results for v in data["daily"]["temperature_2m_min"] if v is not None]
        return {"kind": "normals", "place": place["name"], "month": month, "years": f"{last - years + 1}–{last}",
                "max": round(mean(highs), 1), "min": round(mean(lows), 1)}
    except (TypeError, KeyError, ValueError):
        return None


def for_month(place, month, *, today=None):
    """Forecast for an unset or current month, otherwise that month's recent averages."""
    today = today or datetime.now(PAKISTAN_TZ).date()
    if month in {"", "Not specified", calendar.month_name[today.month]}:
        return forecast(place)
    return month_normals(place, month, today=today)


def _deg(value):
    return "unknown" if value is None else f"{round(value) + 0:.0f}°C"  # No "-0°C".


def summary(w):
    """One plain-text line for the model's context."""
    if not w:
        return ""
    if w["kind"] == "normals":
        return (f"Typical {w['month']} weather near {w['place']} (Open-Meteo historical averages, {w['years']}): "
                f"daytime highs about {_deg(w['max'])}, nights about {_deg(w['min'])}. Grid-model averages, not a forecast; "
                "nights in valleys, meadows and camps are often several degrees colder.")
    c = w["current"]
    days = "; ".join(f"{d['date']}: {describe(d['code'])[0].lower()}, {_deg(d['min'])} to {_deg(d['max'])}"
                     + ("" if d["rain_chance"] is None else f", {d['rain_chance']}% chance of precipitation")
                     for d in w["days"])
    return (f"Current weather near {w['place']} at {w['time'].replace('T', ' ')} local time (Open-Meteo forecast model): "
            f"{describe(c['code'])[0].lower()}, {_deg(c['temp'])} (feels like {_deg(c['feels'])}), wind "
            f"{c['wind'] or 0:.0f} km/h. Next 7 days: {days}. Model forecast, not a road-condition report.")
