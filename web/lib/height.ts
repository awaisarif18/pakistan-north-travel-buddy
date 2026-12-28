// The standard atmosphere, for the climb on the landing page.

/** Air pressure at a height in metres, as a part of the pressure at sea level. */
export const airAt = (m: number) => (1 - 2.25577e-5 * m) ** 5.2559;
/** Where water boils at a height in metres, in °C (Clausius–Clapeyron). */
export const boilsAt = (m: number) => 1 / (1 / 373.15 - (8.314 * Math.log(airAt(m))) / 40660) - 273.15;
