(() => {
  const { spots, point, imagePoint, castingPlan } = Pucol;
  const $ = (id) => document.getElementById(id);
  const map = $('field-map');
  const view = $('map-view');
  const overview = [780, 592];
  const landmarks = [
    { name: 'Plaça de l’Estany', position: imagePoint(39.61519, -0.25993) },
    { name: 'Espai Voramar', position: imagePoint(39.60771, -0.26707) },
    { name: 'Rosa dels Vents', position: imagePoint(39.60672, -0.26575) },
    { name: 'Restaurante El Turco', position: imagePoint(39.60692, -0.26560), minZoom: 2 },
  ];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const zoomLimit = 12;
  const detailZoom = 7.5;
  let center = [...overview];
  let zoom = 1;
  let current = spots[0];
  let side = 0;
  let available = false;
  let location;
  let drag;

  function layout() {
    const width = 1000 / zoom;
    const height = width * 1055 / 1280;
    const x = clamp(center[0] - width / 2, 0, 1280 - width);
    const y = clamp(center[1] - height / 2, 0, 1055 - height);
    center = [x + width / 2, y + height / 2];
    return { x, y, width, height };
  }

  function path(points, style) {
    return '<polyline class="' + style + '" points="' + points.map((pos) => pos.join(',')).join(' ') + '"/>';
  }

  function arrow(start, end, style, scale) {
    const distance = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const x = (end[0] - start[0]) / distance;
    const y = (end[1] - start[1]) / distance;
    const size = Math.min(7 * scale, distance * 0.39);
    const back = [end[0] - x * size, end[1] - y * size];
    const wing = size * 0.63;
    return path([start, end], style) +
      path([[back[0] - y * wing, back[1] + x * wing], end, [back[0] + y * wing, back[1] - x * wing]], style);
  }

  function draw() {
    const { x, y, width, height } = layout();
    const scale = width / Math.max(1, map.clientWidth);
    const details = zoom >= 2.4;
    const visible = ([px, py]) => px >= x + scale * 8 && px <= x + width - scale * 8 &&
      py >= y + scale * 8 && py <= y + height - scale * 8;
    const position = ([px, py]) => 'left:' + (px - x) / width * 100 + '%;top:' + (py - y) / height * 100 + '%';
    const route = castingPlan(current, side);
    view.setAttribute('viewBox', [x, y, width, height].join(' '));
    map.classList.toggle('map-draggable', zoom > 1);
    $('map-zoom-out').disabled = zoom === 1;
    $('map-zoom-in').disabled = zoom === zoomLimit;

    const pinList = spots.filter((spot) => visible(point(spot)) && (spot.id !== current.id || !details));
    $('markers').innerHTML = pinList.map((spot) =>
      '<button class="map-pin" type="button" data-spot="' + spot.id + '" data-focus="map-' + spot.id +
      '" style="' + position(point(spot)) + '" aria-label="Ampliar espigón ' + spot.id + ', ' + spot.sector +
      '" aria-pressed="' + (spot.id === current.id) + '">' + spot.id + '</button>').join('');

    const localLandmarks = landmarks.filter((item) => visible(item.position) && zoom >= (item.minZoom ?? 1));
    const labelDirection = (position) => (position[0] - x) / width < 0.34 ? ' label-to-right' : '';
    const labels = localLandmarks.map((item) => '<span class="map-landmark' + labelDirection(item.position) +
      '" style="' + position(item.position) + '"><span>' + item.name + '</span></span>');
    let paths = '';
    if (details) {
      paths += path([current.base, route.stance], 'map-access-line');
      if (visible(current.base)) labels.push('<span class="map-landmark access-label' + labelDirection(current.base) + '" style="' +
        position(current.base) + '"><span>Base ' + current.id + '</span></span>');
      if (available) {
        if (side) {
          paths += arrow(route.stance, route.float, 'map-float-line', scale) +
            path([route.float, route.drift], 'map-float-line map-drift-line') +
            arrow(route.stance, route.bottom, 'map-bottom-line', scale);
        }
        if (visible(route.stance)) labels.push('<span class="map-stance" style="' + position(route.stance) +
          '"><span>Puesto</span></span>');
      }
    }

    if (location && visible(location.position)) {
      const [px, py] = location.position;
      paths += '<circle class="map-accuracy" cx="' + px + '" cy="' + py + '" r="' + location.accuracy / 2.48 + '"/>';
      labels.push('<span class="map-location-dot" style="' + position(location.position) + '"></span>');
    }
    $('map-paths').innerHTML = paths;
    $('map-labels').innerHTML = labels.join('');
  }

  function focusSpot() {
    zoom = detailZoom;
    center = point(current, 0.36, side * 4);
    draw();
  }

  function changeZoom(factor) {
    zoom = clamp(zoom * factor, 1, zoomLimit);
    if (zoom === 1) center = [...overview];
    draw();
  }

  function show(spot, chosenSide, hasForecast, focus) {
    const changed = spot.id !== current.id || side !== chosenSide;
    current = spot;
    side = chosenSide;
    available = hasForecast;
    if (focus || (changed && zoom >= 2.4)) focusSpot();
    else draw();
  }

  function status(message) {
    $('map-status').textContent = message;
    $('map-status').hidden = !message;
  }

  $('map-detail').addEventListener('click', focusSpot);
  $('map-overview').addEventListener('click', () => {
    zoom = 1;
    center = [...overview];
    draw();
  });
  $('map-zoom-in').addEventListener('click', () => changeZoom(1.6));
  $('map-zoom-out').addEventListener('click', () => changeZoom(1 / 1.6));
  $('map-location').addEventListener('click', () => {
    if (!navigator.geolocation) {
      status('Este navegador no tiene acceso al GPS. Abre la versión web segura desde el móvil.');
      return;
    }
    status('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const position = imagePoint(coords.latitude, coords.longitude);
      if (position[0] < 0 || position[0] > 1280 || position[1] < 0 || position[1] > 1055) {
        location = undefined;
        status('Tu ubicación está fuera de este plano.');
        draw();
        return;
      }
      location = { position, accuracy: coords.accuracy };
      zoom = Math.max(zoom, 3.2);
      center = [...position];
      draw();
      status('Ubicación del móvil · margen de unos ' + Math.round(coords.accuracy) + ' m.');
    }, ({ code }) => {
      status(code === 1 ? 'Activa el permiso de ubicación en el navegador para mostrarte en el mapa.' :
        'El móvil no ha podido obtener tu ubicación. Vuelve a probar al aire libre.');
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 });
  });

  map.addEventListener('pointerdown', (event) => {
    if (zoom === 1 || event.button !== 0 || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    map.setPointerCapture(event.pointerId);
  });
  map.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    const scale = layout().width / map.clientWidth;
    center[0] -= (event.clientX - drag.x) * scale;
    center[1] -= (event.clientY - drag.y) * scale;
    drag.x = event.clientX;
    drag.y = event.clientY;
    draw();
  });
  const endDrag = (event) => { if (drag?.id === event.pointerId) drag = undefined; };
  map.addEventListener('lostpointercapture', endDrag);
  map.addEventListener('pointerup', endDrag);
  map.addEventListener('pointercancel', endDrag);
  new ResizeObserver(draw).observe(map);
  globalThis.PucolMap = { show };
})();
