(() => {
  const { urls, spots, geographic, castingPlan, plan, rankSpots, setups, species, dateKey } = Pucol;
  const $ = (id) => document.getElementById(id);
  const timezone = 'Europe/Madrid';
  const hourFormat = new Intl.DateTimeFormat('es-ES', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dateFormat = new Intl.DateTimeFormat('es-ES', { timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric' });
  const shortDay = new Intl.DateTimeFormat('es-ES', { timeZone: timezone, weekday: 'short', day: 'numeric' });
  const updatedFormat = new Intl.DateTimeFormat('es-ES', { timeZone: timezone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const time = (seconds) => hourFormat.format(seconds * 1000);
  const capitalize = (value) => value[0].toUpperCase() + value.slice(1);
  const dayDate = (key) => Date.parse(key + 'T12:00:00Z');
  const range = ({ start, end }) => time(start) + '–' + time(end);
  const number = (value, digits = 0) => new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
  const compass = (direction) => Number.isFinite(direction)
    ? ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(direction / 45) % 8] : '—';
  const scoreClass = (score) => score >= 72 ? '' : 'moderate';
  const cacheKey = 'pesca-pucol-forecast-v1';
  const targetsKey = 'pesca-pucol-targets-v1';
  const cacheAge = 6 * 60 * 60 * 1000;
  let forecast;
  let dayKey;
  let dayWasChosen = false;
  let startTime;
  let spotId;
  let manualSide;
  let source;
  let forecastBundle;
  const selectors = Array.from(document.querySelectorAll('[data-fishing-target]'));

  function render(focusMap = false) {
    const active = document.activeElement;
    const restore = active instanceof HTMLButtonElement && active.dataset.focus
      ? active.dataset.focus : null;
    const day = forecast?.days.find((item) => item.key === dayKey);
    const window = day?.windows.find((entry) => entry.start === startTime) ?? day?.best;
    const ranked = window ? rankSpots(window.samples) : spots;
    const spot = ranked.find((entry) => entry.id === spotId) ?? ranked[0];
    renderHero(day, window, spot, ranked[0]);
    renderDays(day);
    renderHours(day, window);
    renderSpots(spot, ranked, window, focusMap);
    renderGear(day, window);
    if (restore) {
      const restored = document.querySelector('[data-focus="' + CSS.escape(restore) + '"]');
      (restored ?? (focusMap ? $('map-detail') : null))?.focus({ preventScroll: true });
    }
  }

  function renderHero(day, window, spot, topSpot) {
    const date = day ? capitalize(dateFormat.format(dayDate(day.key))) : null;
    const metrics = $('metrics');
    metrics.hidden = !window;
    if (!window) {
      $('hero').innerHTML = '<p class="eyebrow">' + (date || 'Próxima salida') +
        '</p><h2 id="window-heading">' + (day ? 'Sin franja recomendada' : 'Previsión no disponible') +
        '</h2><p class="hero-caption">' + (day ? [...day.reasons].join(' · ') :
          'Vuelve a actualizar cuando tengas conexión. Puedes consultar el mapa de espigones.') + '</p>';
      metrics.replaceChildren();
      return;
    }

    const best = forecast.best?.key === day.key && day.best.start === window.start;
    const chosenSpot = spot.id !== topSpot.id ? 'Espigón seleccionado' : 'Espigón sugerido';
    $('hero').innerHTML = '<p class="eyebrow">' + (best ? 'Mejor franja de los próximos 7 días' : 'Franja seleccionada') +
      '</p><h2 id="window-heading">' + date + '</h2><p class="hero-time">' + range(window) +
      '</p><p class="hero-caption"><span class="hero-badge ' + scoreClass(window.score) + '">' +
      window.score + '/100 · ' + (window.score >= 72 ? 'Favorable' : 'Moderada') +
      '</span> ' + chosenSpot + ' ' + spot.id + ' · ' + window.light + '</p>';

    const middle = window.samples[1];
    const water = window.water === null ? '—' : number(window.water, 1) + ' °C';
    const values = [
      ['Oleaje máx.', number(window.wave, 2) + ' m', 'Desde ' + compass(middle.waveDir)],
      ['Viento medio', number(window.wind) + ' km/h', 'Desde ' + compass(middle.windDir) + ' · rachas ' + number(window.gust) + ' km/h'],
      ['Periodo máx.', number(window.period, 1) + ' s', 'Entre olas'],
      ['Agua superficial', water, 'Modelo marino'],
    ];
    metrics.innerHTML = values.map(([label, value, detail]) =>
      '<div class="metric"><div class="metric-label">' + label + '</div><div class="metric-value">' +
      value + '</div><div class="metric-detail">' + detail + '</div></div>').join('');
  }

  function renderDays(day) {
    $('days').innerHTML = (forecast?.days ?? []).map((item) => {
      const label = item.key === dateKey(Date.now() / 1000)
        ? 'Hoy' : capitalize(shortDay.format(dayDate(item.key)).replace('.', ''));
      const score = item.best?.score;
      return '<button class="day" type="button" data-day="' + item.key + '" data-focus="day-' + item.key +
        '" aria-pressed="' + (item === day) + '"><span class="day-name">' + label +
        '</span><span class="day-time">' + (item.best ? range(item.best) : 'Sin franja') +
        '</span><span class="day-score ' + (item.best ? scoreClass(score) : 'blocked') + '">' +
        (item.best ? score + '/100' : [...item.reasons][0]) + '</span></button>';
    }).join('');
  }

  function renderHours(day, window) {
    $('hourly').hidden = !day?.hours.length;
    const windows = new Map((day?.windows ?? []).map((entry) => [entry.start, entry]));
    $('hourly-content').innerHTML = !day?.hours.length ? '' :
      '<table><thead><tr><th scope="col">Hora</th><th scope="col">Olas</th><th scope="col">Rachas</th><th scope="col">Franja</th></tr></thead><tbody>' +
      day.hours.map((hour) => {
        const entry = windows.get(hour.time);
        const label = entry ? '<button type="button" data-start="' + entry.start +
          '" data-focus="hour-' + entry.start + '" aria-pressed="' + (window?.start === entry.start) +
          '">Elegir · ' + entry.score + '/100</button>' : hour.reasons.join(', ') || '—';
        return '<tr><th scope="row">' + time(hour.time) + '</th><td>' +
          (Number.isFinite(hour.wave) ? number(hour.wave, 2) + ' m' : '—') + '</td><td>' +
          (Number.isFinite(hour.gust) ? number(hour.gust) + ' km/h' : '—') + '</td><td>' + label + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderSpots(spot, ranked, window, focusMap = false) {
    const sideName = (side) => side === 1 ? 'Lado norte' : side === -1 ? 'Lado sur' : 'Sin lado claro';
    const side = window ? (manualSide ?? spot.side) : 0;
    PucolMap.show(spot, side, Boolean(window), focusMap);
    const coordinates = (position) => geographic(position).map((value) => value.toFixed(5));
    const mapLink = (position) => 'https://www.google.com/maps/search/?api=1&query=' +
      coordinates(position).join('%2C');
    const stance = castingPlan(spot, side).stance;
    const top = window && ranked[0].id === spot.id;
    const tied = top && ranked[0].cover === ranked[1].cover;
    $('spot-detail').innerHTML = '<p class="eyebrow">' + spot.sector +
      '</p><h3>Espigón ' + spot.id + '</h3><p>' + (window ? '<strong>' + sideName(spot.side) + '</strong> · ' +
        (tied ? 'Hay empate en el resguardo estimado. El orden prioriza el tramo central.' :
          top ? 'Mayor resguardo estimado para esta franja.' :
            spot.cover ? 'Alternativa para esta franja.' : 'La geometría apenas ofrece resguardo para esta franja.') :
        'Selecciona una franja con previsión para ver el puesto y los lances.') + '</p>' +
      (window ? '<p>Empieza en el puesto marcado, aproximadamente a medio espigón, si puedes llegar por roca seca y firme. ' +
        (side ? 'Azul para el corcho y ámbar para el fondo. La línea azul discontinua indica la deriva de prueba.' :
          'Elige el lado que veas más tranquilo y libre para dibujar los lances.') + '</p>' +
        '<div class="side-picker" role="group" aria-label="Lado del plano de lance">' +
        [1, -1].map((option) => '<button type="button" data-side="' + option +
          '" data-focus="side-' + option + '" aria-pressed="' + (side === option) + '">' +
          sideName(option) + '</button>').join('') + '</div>' : '') +
      '<div class="link-row spot-links"><a href="' + mapLink(spot.base) + '" target="_blank" rel="noopener">Ver base en Maps</a>' +
      (window ? '<a href="' + mapLink(stance) + '" target="_blank" rel="noopener">Abrir el puesto en Maps</a>' : '') + '</div>' +
      (window ? '<p class="spot-coordinate">Puesto orientativo · ' + coordinates(stance).join(', ') + '</p>' : '');
    $('spot-list').innerHTML = ranked.map((entry) => '<button class="spot-choice" type="button" data-spot="' + entry.id +
      '" data-focus="list-' + entry.id + '" aria-pressed="' + (entry.id === spot.id) + '"><strong>Espigón ' + entry.id +
      '</strong><span>' + (window ? sideName(entry.side) : entry.sector) + '</span></button>').join('');
  }

  function renderGear(day, window) {
    $('gear-subtitle').textContent = window ? capitalize(shortDay.format(dayDate(day.key))) + ' · ' + range(window) :
      'Montajes de referencia para mar manejable.';
    $('gear').innerHTML = setups(window, selectors.map((select) => select.value)).map((gear, index) =>
      '<article class="gear-card"><p class="eyebrow">' + (index === 0 ? 'Deriva cerca de la roca' : 'Lance hacia agua libre') +
      '</p><h3>' + gear.name + '</h3>' + PucolRigs.draw(gear, index) + '<dl><dt>Cebo</dt><dd>' + gear.bait + '</dd><dt>Anzuelo</dt><dd>' +
      gear.hook + '</dd><dt>Montaje</dt><dd>' + gear.rig + '</dd><dt>' + (index === 0 ? 'Cala' : 'Al fondo') +
      '</dt><dd>' + gear.depth + '</dd><dt>Zona de lance</dt><dd>' + gear.target + '</dd>' +
      (gear.hour ? '<dt>Cuándo probar</dt><dd>' + gear.hour + '</dd>' : '') + '</dl></article>').join('');
  }

  function display(bundle, mode) {
    forecast = plan(bundle);
    forecastBundle = bundle;
    source = mode;
    const preferredDay = forecast.best?.key ?? forecast.days[0]?.key;
    if ((!dayWasChosen && preferredDay !== dayKey) || !forecast.days.some((day) => day.key === dayKey)) {
      dayKey = preferredDay;
      dayWasChosen = false;
      startTime = undefined;
      spotId = undefined;
      manualSide = undefined;
    }
    $('connection').textContent = (mode === 'live' ? 'Open-Meteo · consultado ' : 'Última previsión guardada · ') +
      updatedFormat.format(bundle.fetchedAt);
    render();
  }

  function cachedBundles() {
    let local;
    try { local = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
    return [forecastBundle, local, globalThis.PucolSnapshot]
      .filter((entry) => entry && Number.isFinite(entry.fetchedAt) && Date.now() >= entry.fetchedAt &&
        Date.now() - entry.fetchedAt <= cacheAge)
      .sort((a, b) => b.fetchedAt - a.fetchedAt);
  }

  async function get(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
    if (!response.ok) throw new Error('Respuesta ' + response.status);
    return response.json();
  }

  async function refresh() {
    const button = $('refresh');
    button.disabled = true;
    try {
      const [marine, weather] = await Promise.all([get(urls.marine), get(urls.weather)]);
      const bundle = { marine, weather, fetchedAt: Date.now() };
      display(bundle, 'live');
      try { localStorage.setItem(cacheKey, JSON.stringify(bundle)); } catch {}
    } catch {
      if (!showCache()) {
        forecast = undefined;
        source = undefined;
        $('connection').textContent = 'Sin conexión con la previsión';
        render();
      }
    } finally {
      button.disabled = false;
    }
  }

  function showCache() {
    for (const bundle of cachedBundles()) {
      try {
        if (bundle !== forecastBundle || source !== 'cache') display(bundle, 'cache');
        return true;
      } catch {
        // Prueba la siguiente copia si esta respuesta está incompleta.
      }
    }
    return false;
  }

  $('refresh').addEventListener('click', refresh);
  let savedTargets;
  try { savedTargets = JSON.parse(localStorage.getItem(targetsKey)); } catch {}
  selectors.forEach((select, index) => {
    select.innerHTML = Object.entries(species).map(([key, target]) =>
      '<option value="' + key + '">' + target.name + '</option>').join('');
    if (Object.hasOwn(species, savedTargets?.[index])) select.value = savedTargets[index];
    select.addEventListener('change', () => {
      try { localStorage.setItem(targetsKey, JSON.stringify(selectors.map((item) => item.value))); } catch {}
      const day = forecast?.days.find((item) => item.key === dayKey);
      renderGear(day, day?.windows.find((entry) => entry.start === startTime) ?? day?.best);
    });
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-day], button[data-start], button[data-spot], button[data-side]');
    if (!button) return;
    if (button.dataset.day) {
      dayKey = button.dataset.day;
      dayWasChosen = true;
      startTime = undefined;
      spotId = undefined;
      manualSide = undefined;
    }
    if (button.dataset.start) {
      startTime = Number(button.dataset.start);
      dayWasChosen = true;
      spotId = undefined;
      manualSide = undefined;
    }
    if (button.dataset.spot) {
      spotId = Number(button.dataset.spot);
      manualSide = undefined;
    }
    if (button.dataset.side) manualSide = Number(button.dataset.side);
    render(Boolean(button.dataset.spot || button.dataset.side));
  });
  renderSpots(spots[0], spots, null);
  renderGear(null, null);
  showCache();
  refresh();
  setInterval(() => {
    if (forecastBundle && Date.now() - forecastBundle.fetchedAt <= cacheAge) {
      display(forecastBundle, source);
    } else if (forecast && !$('refresh').disabled) {
      refresh();
    }
  }, 60000);
})();
