(() => {
  const float = `
    <path d="M92 20 V234" class="rig-line"/>
    <path d="M0 65 Q 15 61 30 65 T 60 65 T 90 65 T 120 65 T 150 65 T 180 65 T 210 65 T 240 65 T 270 65 T 300 65"
      class="rig-water"/>
    <path d="M92 39 V53" class="rig-stem"/>
    <path d="M92 51 C86 54 83 63 84 70 Q92 85 100 70 C101 63 98 54 92 51Z" fill="#087db1" stroke="#174c60" stroke-width="1.5"/>
    <path d="M86 58 H98" stroke="#fafff5" stroke-width="3"/>
    <circle cx="92" cy="107" r="4" class="rig-weight"/><circle cx="92" cy="124" r="3.3" class="rig-weight"/>
    <circle cx="92" cy="138" r="2.7" class="rig-weight"/>
    <path d="M92 224 V237 Q92 248 84 246 Q77 244 81 235 L83 231" class="rig-line"/>
    <path d="M85 232 Q76 237 83 242 Q89 245 91 239" class="rig-bait"/>
    <path d="M51 67 H61 M55 67 V229 M51 229 H61 M109 67 H138 M101 125 H138 M107 237 H138" class="rig-guide"/>
    <text x="146" y="71">Corcho</text><text x="146" y="129">Perdigones</text>
    <text x="146" y="241">Anzuelo y cebo</text>
    <text x="48" y="149" class="rig-small" transform="rotate(-90 48 149)" text-anchor="middle">Cala inicial</text>
    <text x="99" y="30" class="rig-small">Línea principal</text>
  `;
  const bottom = `
    <path d="M24 28 L133 167" class="rig-line"/>
    <path d="M131 170 Q164 198 238 208" class="rig-line"/>
    <path d="M0 65 Q 15 61 30 65 T 60 65 T 90 65 T 120 65 T 150 65 T 180 65 T 210 65 T 240 65 T 270 65 T 300 65"
      class="rig-water"/>
    <path d="M0 225 Q38 207 81 221 T159 224 Q204 232 252 221 L300 227 V260 H0Z" fill="#e1d4b8"/>
    <path d="M0 225 Q38 207 81 221 T159 224 Q204 232 252 221 L300 227" class="rig-bed"/>
    <path d="M82 97 Q110 123 106 133 Q96 135 82 97Z" class="rig-weight"/>
    <path d="M85 101 L103 126" stroke="#fcf7e9" stroke-width="2"/>
    <circle cx="115" cy="145" r="4" fill="#c47b24" stroke="#794c19" stroke-width="1.5"/>
    <circle cx="125" cy="157" r="4" fill="#fbf8ee" stroke="#263f3e" stroke-width="1.7"/>
    <circle cx="132" cy="167" r="4" fill="#fbf8ee" stroke="#263f3e" stroke-width="1.7"/>
    <path d="M236 207 Q250 204 250 212 Q250 220 240 217 L235 215" class="rig-line"/>
    <path d="M231 213 Q232 207 239 211 T248 211" class="rig-bait"/>
    <path d="M112 115 H147 M126 145 H147 M141 164 H147 M199 172 L190 195 M243 195 V180 H257" class="rig-guide"/>
    <text x="153" y="119">Plomo corrido</text><text x="153" y="149">Perla</text>
    <text x="153" y="168">Quitavueltas</text><text x="203" y="175" class="rig-small">Bajo</text>
    <text x="273" y="178" class="rig-small" text-anchor="end">Cebo</text>
    <text x="83" y="29" class="rig-small">Línea principal</text><text x="15" y="249" class="rig-small">Fondo</text>
  `;

  function draw(gear, index) {
    const [main, line] = gear.rig.split(' · ');
    const info = index === 0 ? [main, 'Cala inicial 0,8–1,5 m'] : [main, line];
    return '<figure class="rig-figure ' + (index === 0 ? 'rig-float' : 'rig-bottom') + '">' +
      '<svg viewBox="0 0 300 260" role="img" aria-label="' + (index === 0 ?
        'Corcho en superficie, perdigones repartidos y anzuelo con cebo bajo el agua.' :
        'Plomo que corre por la línea, perla protectora, quitavueltas y bajo con anzuelo cebado en el fondo.') +
      '">' + (index === 0 ? float : bottom) + '</svg><figcaption><strong>' + info[0] +
      '</strong><span>' + info[1] + '</span><span>' + gear.hook + '</span><span>Cebo · ' + gear.bait +
      '</span></figcaption></figure>';
  }

  globalThis.PucolRigs = { draw };
})();
