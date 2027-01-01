(function () {
  const HOUR = 3600;
  const timezone = 'Europe/Madrid';
  const calendar = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const dateKey = (seconds) => calendar.format(seconds * 1000);
  const marineFields = 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature';
  const weatherFields = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,precipitation_probability';
  const common = '&forecast_days=7&timeformat=unixtime&timezone=Europe%2FMadrid';
  const urls = {
    marine: 'https://marine-api.open-meteo.com/v1/marine?latitude=39.608&longitude=-0.253&hourly=' + marineFields + common + '&cell_selection=sea',
    weather: 'https://api.open-meteo.com/v1/forecast?latitude=39.608&longitude=-0.2654&hourly=' + weatherFields + '&daily=sunrise,sunset' + common,
  };

  // Extremos digitalizados en la ortofoto PNOA de 1280 × 1055, de norte a sur.
  const spots = [
    { id: 1, sector: 'Extremo norte', base: [899, 290], tip: [967, 317] },
    { id: 2, sector: 'Tramo norte', base: [835, 411], tip: [907, 438] },
    { id: 3, sector: 'Centro norte', base: [785, 529], tip: [854, 560] },
    { id: 4, sector: 'Centro sur', base: [720, 646], tip: [800, 681] },
    { id: 5, sector: 'Tramo sur', base: [673, 794], tip: [747, 805] },
    { id: 6, sector: 'Extremo sur', base: [642, 944], tip: [719, 955] },
  ];

  const finite = Number.isFinite;
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const cross = ([x, y], [u, v]) => x * v - y * u;
  const radians = (degrees) => degrees * Math.PI / 180;

  function point(spot, fraction = 0.65, offset = 0) {
    const [dx, dy] = spot.tip.map((tip, index) => tip - spot.base[index]);
    const length = Math.hypot(dx, dy);
    return [spot.base[0] + fraction * dx + offset * dy / length,
      spot.base[1] + fraction * dy - offset * dx / length];
  }

  function geographic([x, y]) {
    return [39.6205 - y / 1055 * 0.0235, -0.286 + x / 1280 * 0.037];
  }

  function imagePoint(latitude, longitude) {
    return [(longitude + 0.286) / 0.037 * 1280, (39.6205 - latitude) / 0.0235 * 1055];
  }

  function castingPlan(spot, side) {
    const fraction = 0.48;
    const length = Math.hypot(spot.tip[0] - spot.base[0], spot.tip[1] - spot.base[1]);
    // Un píxel equivale a unos 2,48 m en la ortofoto a la latitud de Puçol.
    const pixels = (metres) => metres / 2.48;
    const at = (seaward, sideways) => point(spot, fraction + pixels(seaward) / length, side * pixels(sideways));
    const stance = at(0, 0);
    if (!side) return { stance };
    const float = at(8, 8);
    const drift = at(25, 8);
    const bottom = at(6, 30);
    return { stance, float, drift, bottom };
  }

  function behindRock(spot, origin, degrees) {
    const ray = [Math.sin(radians(degrees)), -Math.cos(radians(degrees))];
    const segment = spot.tip.map((tip, index) => tip - spot.base[index]);
    const displacement = spot.base.map((base, index) => base - origin[index]);
    const determinant = cross(ray, segment);
    if (Math.abs(determinant) < 0.00001) return false;
    const distance = cross(displacement, segment) / determinant;
    const fraction = cross(displacement, ray) / determinant;
    return distance > 0 && distance < 45 && fraction > 0.1 && fraction < 0.96;
  }

  function rankSpots(samples) {
    return spots.map((spot) => {
      const sides = [1, -1].map((side) => {
        let hits = 0;
        let total = 0;
        for (const hour of samples) {
          const waves = [[hour.wave, hour.waveDir], [hour.swell, hour.swellDir]];
          for (const [height, direction] of waves) {
            if (!finite(height) || height < 0.12 || !finite(direction)) continue;
            for (const delta of [-15, 0, 15]) {
              const origin = point(spot, 0.65, side * 8);
              if (behindRock(spot, origin, direction + delta)) hits += height;
              total += height;
            }
          }
        }
        return { side, cover: total ? Math.round(hits / total * 100) : 0 };
      }).sort((a, b) => b.cover - a.cover);
      const [best, other] = sides;
      return { ...spot, cover: best.cover, side: best.cover - other.cover >= 10 ? best.side : 0 };
    }).sort((a, b) => b.cover - a.cover || Math.abs(a.id - 3.5) - Math.abs(b.id - 3.5) || a.id - b.id);
  }

  function extractRows(bundle) {
    const m = bundle.marine.hourly;
    const w = bundle.weather.hourly;
    const daily = bundle.weather.daily;
    if (!Array.isArray(m?.time) || !Array.isArray(w?.time) || !Array.isArray(daily?.time)) {
      throw new Error('Respuesta de previsión incompleta');
    }
    const seaIndices = new Map(m.time.map((time, index) => [time, index]));
    const sun = new Map(daily.time.map((time, i) => [
      dateKey(time), { sunrise: daily.sunrise?.[i], sunset: daily.sunset?.[i] },
    ]));
    const rows = w.time.map((time, i) => {
      const seaIndex = seaIndices.get(time);
      return {
        time,
        wave: m.wave_height?.[seaIndex], waveDir: m.wave_direction?.[seaIndex], period: m.wave_period?.[seaIndex],
        swell: m.swell_wave_height?.[seaIndex], swellDir: m.swell_wave_direction?.[seaIndex],
        swellPeriod: m.swell_wave_period?.[seaIndex], water: m.sea_surface_temperature?.[seaIndex],
        wind: w.wind_speed_10m?.[i], gust: w.wind_gusts_10m?.[i], windDir: w.wind_direction_10m?.[i],
        code: w.weather_code?.[i], rain: w.precipitation_probability?.[i],
      };
    });
    if (!rows.some((row) => finite(row.wave) && finite(row.gust))) throw new Error('Faltan datos de mar y viento');
    return { rows, sun };
  }

  function exclusions(hour) {
    if ([hour.wave, hour.period, hour.waveDir, hour.wind, hour.gust, hour.code].some((value) => !finite(value))) {
      return ['Datos incompletos'];
    }
    const reasons = [];
    if (hour.wave >= 0.65 || (hour.wave >= 0.4 && hour.period >= 7) ||
        (hour.swell >= 0.35 && hour.swellPeriod >= 8)) reasons.push('Oleaje o mar de fondo');
    if (hour.wind >= 23 || hour.gust >= 33) reasons.push('Viento o rachas');
    if (hour.code >= 95) reasons.push('Tormenta');
    return reasons;
  }

  function assess(samples, sunrise, sunset) {
    const wind = mean(samples.map((hour) => hour.wind));
    const wave = Math.max(...samples.map((hour) => hour.wave));
    const gust = Math.max(...samples.map((hour) => hour.gust));
    const period = Math.max(...samples.map((hour) => hour.period));
    const rain = Math.max(0, ...samples.map((hour) => hour.rain).filter(finite));
    const waterSamples = samples.map((hour) => hour.water).filter(finite);
    const start = samples[0].time;
    const end = samples.at(-1).time;
    const lightDistance = Math.min(start - sunrise, sunset - end) / HOUR;
    const coastWind = Math.max(...samples.map((hour) => finite(hour.windDir)
      ? hour.wind * Math.max(0, Math.cos(radians(hour.windDir - 110))) : 0));
    const score = Math.round(clamp(98 - wave * 28 - gust * 0.55 - wind * 0.35 -
      coastWind * 0.25 - rain * 0.1 - Math.max(0, period - 5) * 1.8 -
      Math.min(4, lightDistance) * 4, 0, 100));
    return {
      start, end, samples, wind, wave, gust, period, score, rain,
      water: waterSamples.length ? mean(waterSamples) : null,
      light: lightDistance < 1.2 ? (start - sunrise < sunset - end ? 'Al amanecer' : 'Cerca del ocaso') : 'Con luz de día',
    };
  }

  function plan(bundle, now = Date.now()) {
    const { rows, sun } = extractRows(bundle);
    const today = dateKey(now / 1000);
    const days = new Map([...sun].filter(([key]) => key >= today).map(([key]) => [
      key, { key, windows: [], reasons: new Set(), hours: [], ...sun.get(key) },
    ]));
    for (const [index, hour] of rows.entries()) {
      if (hour.time < now / 1000) continue;
      const day = days.get(dateKey(hour.time));
      if (!day || hour.time < day.sunrise || hour.time > day.sunset) continue;
      day.hours.push({ ...hour, reasons: exclusions(hour) });
      const next = rows[index + 1];
      const end = rows[index + 2];
      if (next?.time !== hour.time + HOUR || end?.time !== hour.time + 2 * HOUR || end.time > day.sunset) continue;
      const samples = [hour, next, end];
      const reasons = samples.flatMap(exclusions);
      reasons.forEach((reason) => day.reasons.add(reason));
      if (!reasons.length) day.windows.push(assess(samples, day.sunrise, day.sunset));
    }
    for (const day of days.values()) {
      day.windows.sort((a, b) => b.score - a.score || a.start - b.start);
      day.best = day.windows[0];
      if (!day.best && !day.reasons.size) day.reasons.add(day.hours.length ? 'Sin dos horas completas con luz' : 'Sin franjas de luz restantes');
    }
    const allDays = [...days.values()];
    const best = allDays.filter((day) => day.best).sort((a, b) =>
      b.best.score - a.best.score || a.best.start - b.best.start)[0];
    return { days: allDays, best };
  }

  const species = {
    general: { name: 'Variado' },
    sargo: {
      name: 'Sargo',
      hour: 'Prueba al amanecer o con luz baja. Si el mar está manejable, busca espuma fina que derive junto a la roca.',
      rigs: [
        {
          bait: 'Trocito de gamba o navaja',
          hook: 'N.º 6–8 · fuerte, pata corta',
          calaLabel: '30–50 cm sobre el fondo',
          depth: 'Sonda en la trayectoria del corcho. Empieza con el cebo 30–50 cm por encima del fondo y sube si roza la piedra.',
          target: 'Deja pasar el corcho por el borde de la espuma, fuera de la roca, en paralelo al espigón.',
        },
        {
          bait: 'Navaja o gusano americano',
          hook: 'N.º 4–6 · fuerte, pata corta',
          target: 'Busca una lengua de arena junto al borde de la roca. Cambia unos metros de dirección si el plomo se engancha.',
        },
      ],
    },
    dorada: {
      name: 'Dorada',
      hour: 'Empieza con luz baja y agua que permita mantener el cebo cerca del fondo. La arena y una presentación estable pesan más que encontrar espuma.',
      rigs: [
        {
          bait: 'Trocito de gamba o navaja',
          hook: 'N.º 4–6 · fuerte, pata corta',
          calaLabel: '20–40 cm sobre el fondo',
          depth: 'Sonda sobre arena y empieza a 20–40 cm del fondo. Si el corcho sale enseguida de la zona o el cebo se levanta mucho, usa la caña de fondo.',
          target: 'Prueba la cara resguardada sobre arena, cerca del cambio de fondo. Mantén el cebo abajo. La caña de fondo es la primera opción.',
        },
        {
          bait: 'Tita pequeña, navaja o cangrejo pequeño',
          hook: 'N.º 2–4 · fuerte, tipo chinu',
          target: 'Lanza hacia un claro de arena junto al cambio con la roca. Si el plomo se queda estable y sale limpio, repite el ángulo.',
        },
      ],
    },
    lubina: {
      name: 'Lubina',
      hour: 'Prioriza el amanecer o el tramo de luz antes del ocaso. Mira si hay peces pequeños o espuma que se desplaza por un borde.',
      rigs: [
        {
          bait: 'Tira fina de sardina o gamba',
          hook: 'N.º 4–6 · fuerte, pata media',
          calaLabel: 'Empieza a media agua',
          depth: 'Sonda primero. Empieza a media agua y baja en pasos si ves actividad más abajo o si el primer pase no da señales.',
          target: 'Pasa el corcho por la unión entre el agua movida y la lisa, siguiendo la deriva visible desde la roca seca.',
        },
        {
          bait: 'Tira de sardina o de sepia',
          hook: 'N.º 1–2 · fuerte, pata media',
          target: 'Prueba el lado de agua más lisa, junto al borde del agua movida, siempre que el plomo se mantenga en su sitio.',
        },
      ],
    },
  };

  function setups(window, objectives = []) {
    const calm = !window || (window.wave < 0.35 && window.wind < 13 && window.gust < 22);
    const cold = finite(window?.water) && window.water < 17;
    const base = [
      {
        name: 'Caña con corcho',
        bait: calm ? 'Gamba pelada en trocitos' : 'Coreano o trocito de gamba',
        hook: calm ? 'N.º 8–10 · fino, pata corta' : 'N.º 6–8 · pata media',
        rig: calm ? 'Corcho de 3–5 g · plomeado repartido' : 'Corcho de 6–10 g · lastre más agrupado',
        calaLabel: 'Cala inicial 0,8–1,5 m',
        depth: 'Sonda primero. Empieza con 0,8–1,5 m de cala. Si no hay picadas, baja el cebo hasta dejarlo unos 30–50 cm por encima del fondo, vigilando el roce con la roca.',
        target: 'Deja derivar el corcho en paralelo al borde de roca, por el lado elegido y con la línea a la vista.',
      },
      {
        name: 'Caña a fondo',
        bait: cold ? 'Coreano o americano' : 'Americano o cangrejo pequeño',
        hook: cold ? 'N.º 4–6 · pata media' : 'N.º 2–4 · tipo chinu',
        rig: calm ? 'Plomo corrido de 30–50 g · bajo de 60–80 cm' : 'Plomo corrido de 50–70 g · bajo de 40–60 cm',
        depth: 'Tensa el hilo tras tocar fondo. Usa el menor peso que mantenga el aparejo en su sitio y respeta el rango de lance de tu caña.',
        target: 'Prueba un lance oblicuo de 20–40 m hacia agua libre, separado de la roca. Recoge si notas enganches y cambia el ángulo.',
      },
    ];
    return base.map((gear, index) => {
      const objective = species[objectives[index]] ?? species.general;
      return { ...gear, ...objective.rigs?.[index], hour: objective.hour };
    });
  }

  const api = { urls, spots, point, geographic, imagePoint, castingPlan, plan, rankSpots, setups, species, dateKey, exclusions };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.Pucol = api;
}());
