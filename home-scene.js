"use strict";

const boothStatuses = {
  free: {label: "Свободен", color: 0x38b397},
  reserved: {label: "Забронирован", color: 0xf3a543},
  occupied: {label: "Занят", color: 0xdf6077},
};
const closedPositions = new Set([38, 63, 88, 113]);
const mockCompanies = ["Контур Кабель", "Вольт Лаб", "Панель Автоматика", "Световая Линия",
  "Север Электрощит", "Точка Подключения"];
const booths = Array.from({length: 150}, (_, index) => index + 1)
  .filter((number) => !closedPositions.has(number))
  .map((number) => {
    const status = number % 7 === 0 || number === 3 ? "occupied"
      : number % 5 === 0 || number === 2 ? "reserved" : "free";
    return {number, status, exhibitor: status === "free" ? null : mockCompanies[(number * 5 + Math.floor(number / 7)) % mockCompanies.length]};
  });

function createExpoScene(canvas, {venueLabel}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "high-performance"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-18, 18, 10, -10, 0.1, 180);
  const right = new THREE.Vector3(1, 0, -1).normalize();
  const forward = new THREE.Vector3(1, 0, 1).normalize();
  const eye = forward.clone().multiplyScalar(46).setY(40);
  const elevation = eye.y / eye.length();
  const groundAt = (x, y, height = 0) => right.clone().multiplyScalar(x).addScaledVector(forward, -y / elevation).setY(height);
  const palette = {
    ground: 0xc6d8e5, asphalt: 0xbfd2e0, road: 0xb9cddd, white: 0xdce8f0,
    wall: 0xc6d9e8, roof: 0xd7e5ee, edge: 0xb3cbdc, glass: 0xa0b9ce,
    glassLight: 0xbacfe0, seam: 0xadc3d5, foliage: 0xaec9d2, red: 0xe12739,
  };
  const standard = (color, roughness = 0.79, metalness = 0.03) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness});
  const unlit = (color) => new THREE.MeshBasicMaterial({color, toneMapped: false});
  const mats = {
    wall: standard(palette.wall), roof: standard(palette.roof), edge: standard(palette.edge),
    white: standard(palette.white), glass: standard(palette.glass, .32, .15),
    glassLight: standard(palette.glassLight, .44), seam: standard(palette.seam),
    recess: standard(0x91acc5, .68),
    foliage: standard(palette.foliage), road: unlit(palette.road), asphalt: unlit(palette.asphalt),
    paving: unlit(0xcbdce7), markings: unlit(0xe7eff3), red: unlit(palette.red),
    featuredRoof: new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: .6, emissive: 0xe8f2fa, emissiveIntensity: .15,
    }),
    featuredWall: standard(0xf5f9fc),
    corridorGlass: new THREE.MeshStandardMaterial({
      color: 0xadc6d6, roughness: .34, transparent: true, opacity: .25, depthWrite: false,
    }),
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const trees = new THREE.IcosahedronGeometry(1, 1);
  const plane = new THREE.PlaneGeometry(220, 220);
  const exteriorGround = new THREE.Color(palette.ground);
  const planGround = new THREE.Color(0xffffff);
  const base = new THREE.Mesh(plane, unlit(palette.ground));
  base.rotation.x = -Math.PI / 2;
  base.position.y = -.07;
  scene.add(base);
  const shadows = new THREE.Mesh(plane, new THREE.ShadowMaterial({color: 0x466685, opacity: .19, depthWrite: false}));
  shadows.rotation.x = -Math.PI / 2;
  shadows.position.y = .035;
  shadows.receiveShadow = true;
  scene.add(shadows);

  const key = new THREE.DirectionalLight(0xf4faff, 1.95);
  key.target.position.copy(groundAt(2, -14));
  key.position.copy(key.target.position).add(new THREE.Vector3(-11, 34, -21));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -38, right: 38, top: 33, bottom: -33, near: .5, far: 95});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .07;
  key.shadow.bias = -.00025;
  key.shadow.radius = 6.5;
  const rim = new THREE.DirectionalLight(0xc5def4, .72);
  rim.position.set(20, 13, 12);
  scene.add(key, key.target, rim, new THREE.HemisphereLight(0xe2eff9, 0x94adc5, 1.48));

  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const shadowInk = shadowCanvas.getContext("2d");
  shadowInk.filter = "blur(15px)";
  shadowInk.fillStyle = "rgba(46, 89, 128, .36)";
  shadowInk.fillRect(38, 36, 53, 55);
  shadowInk.filter = "blur(5px)";
  shadowInk.fillStyle = "rgba(51, 92, 131, .41)";
  shadowInk.fillRect(41, 41, 46, 46);
  const contactMap = new THREE.CanvasTexture(shadowCanvas);
  contactMap.colorSpace = THREE.SRGBColorSpace;
  const contactMaterial = new THREE.MeshBasicMaterial({
    map: contactMap, transparent: true, opacity: .8, depthWrite: false, toneMapped: false,
  });
  const contactPlane = new THREE.PlaneGeometry(1, 1);

  function contact(parent, x, z, width, depth, y = .042, material = contactMaterial) {
    const patch = new THREE.Mesh(contactPlane, material);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(x + .10, y, z + .16);
    patch.scale.set(width * 2.65, depth * 2.65, 1);
    parent.add(patch);
  }

  const staticBoxes = [];
  function box(group, material, x, y, z, width, height, depth, castShadow = true) {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    group.add(mesh);
    if (!material.transparent && !group.userData.cutaway) staticBoxes.push(mesh);
    return mesh;
  }

  function beveled(width, depth, height, radius, material, bevel = Math.min(.08, height / 3)) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2 + radius, -depth / 2);
    shape.lineTo(width / 2 - radius, -depth / 2);
    shape.quadraticCurveTo(width / 2, -depth / 2, width / 2, -depth / 2 + radius);
    shape.lineTo(width / 2, depth / 2 - radius);
    shape.quadraticCurveTo(width / 2, depth / 2, width / 2 - radius, depth / 2);
    shape.lineTo(-width / 2 + radius, depth / 2);
    shape.quadraticCurveTo(-width / 2, depth / 2, -width / 2, depth / 2 - radius);
    shape.lineTo(-width / 2, -depth / 2 + radius);
    shape.quadraticCurveTo(-width / 2, -depth / 2, -width / 2 + radius, -depth / 2);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: height, bevelEnabled: true, bevelSize: bevel,
      bevelThickness: Math.min(.06, bevel), bevelSegments: 2, steps: 1, curveSegments: 5,
    });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function assembly(x, y, turn = 0) {
    const group = new THREE.Group();
    group.position.copy(groundAt(x, y));
    group.rotation.y = turn;
    scene.add(group);
    return group;
  }

  function tree(parent, x, z, height = 1, trunkWidth = 1, castShadow = true) {
    const trunk = .09 * trunkWidth;
    box(parent, mats.edge, x, height * .27, z, trunk, height * .54, trunk, castShadow);
    const crown = new THREE.Mesh(trees, mats.foliage);
    crown.position.set(x, height * .73, z);
    crown.scale.set(height * .25, height * .34, height * .25);
    crown.castShadow = castShadow;
    parent.add(crown);
  }

  function car(parent, material, x, z, turn = 0) {
    const vehicle = new THREE.Group();
    vehicle.position.set(x, .02, z);
    vehicle.rotation.y = turn;
    parent.add(vehicle);
    box(vehicle, material, 0, .12, 0, .27, .17, .56);
    box(vehicle, mats.glassLight, 0, .23, .015, .20, .10, .29);
    for (const wx of [-.13, .13]) {
      for (const wz of [-.17, .17]) box(vehicle, mats.seam, wx, .07, wz, .055, .105, .11);
    }
  }

  function office(x, z, w, d, h, floors, style) {
    const building = new THREE.Group();
    building.position.set(x, 0, z);
    scene.add(building);
    contact(building, 0, 0, w + .22, d + .22);
    const plinth = beveled(w + .29, d + .29, .12, .08, mats.edge);
    building.add(plinth);
    box(building, mats.wall, 0, h / 2 + .17, 0, w - .29, h, d - .29);
    box(building, mats.roof, 0, h + .18, 0, w + .12, .15, d + .12);
    for (const edge of [-1, 1]) {
      box(building, mats.white, 0, h + .29, edge * d / 2, w, .072, .074);
      box(building, mats.white, edge * w / 2, h + .29, 0, .074, .072, d);
    }

    function facade(width, x, z, rotation) {
      const wall = new THREE.Group();
      wall.position.set(x, .17, z);
      wall.rotation.y = rotation;
      building.add(wall);
      const bays = style === "banded" ? 2 : Math.max(3, Math.floor(width / .47));
      const pitch = width / bays;
      const floorHeight = h / floors;
      const windowHeight = floorHeight * .35;
      const pier = pitch * (style === "fluted" ? .36 : .27);
      box(wall, mats.recess, 0, h / 2, -.101, width - .036, h, .038, false);
      for (let bay = 0; bay <= bays; bay++) {
        const side = bay === 0 ? 1 : bay === bays ? -1 : 0;
        const bayX = -width / 2 + bay * pitch + side * pier / 4;
        box(wall, mats.wall, bayX, h / 2, -.047, side ? pier / 2 : pier, h, .126);
      }
      if (style === "fluted") {
        box(wall, mats.wall, 0, .14, -.052, width, .28, .118);
        for (let level = 1; level < floors; level++) {
          box(wall, mats.glassLight, 0, level * floorHeight, -.082, width, .027, .04, false);
        }
      } else {
        for (let level = 0; level < floors; level++) {
          const y = level * floorHeight;
          const spandrel = floorHeight - windowHeight;
          box(wall, mats.wall, 0, y + spandrel / 2, -.052, width, spandrel, .118);
        }
      }
      box(wall, mats.white, 0, h - .019, -.05, width, .05, .13);
    }
    facade(w, 0, d / 2, 0);
    facade(w, 0, -d / 2, Math.PI);
    facade(d, w / 2, 0, Math.PI / 2);
    facade(d, -w / 2, 0, -Math.PI / 2);
    box(building, mats.white, -.18, h + .31, -.15, w * .48, .16, d * .47);
    box(building, mats.edge, w * .22, h + .28, d * .21, .35, .11, .41);
    return building;
  }

  // Buildings occupy different parts of several blocks on the same world grid.
  const city = [
    [8.1, -10.2, 1.45, 1.83, 1.64, 3, "banded", -8],
    [11.5, -10.0, 1.94, 1.65, 3.56, 6, "fluted", -8],
    [9.1, -6.3, 1.59, 1.54, 2.15, 4, "banded", -4],
    [13.0, -5.9, 1.72, 1.36, 3.72, 7, "fluted", -4],
    [16.2, -6.15, 1.55, 1.72, 1.87, 4, "banded", -4],
    [8.0, -1.95, 1.70, 1.42, 2.98, 5, "fluted", 1],
    [11.45, -1.3, 2.14, 1.48, 1.40, 3, "banded", 1],
    [14.9, -1.55, 1.68, 1.55, 2.78, 5, "ribbon", 1],
    [10.6, 3.35, 1.42, 1.61, 1.12, 2, "banded", 5.5],
    [15.15, 3.48, 1.79, 1.58, 1.89, 4, "ribbon", 5.5],
  ];
  const cityShift = -2.65;
  for (const building of city) {
    building[0] += cityShift;
    building[1] += cityShift;
    building[4] *= 1.16;
    building[7] += cityShift;
    office(...building);
  }

  const sceneryTrees = [
    [3.0, -11.8, .97], [3.54, -13.1, 1.28], [4.55, -10.75, .79],
    [7.87, -9.97, .91], [8.87, -4.2, .85], [10.75, .69, .95],
    [16.2, -7.8, 1.04], [15.5, -6.5, .78], [9.24, 4.6, 1.06],
    [8.05, 5.34, 1.29], [8.58, 5.79, .78], [-1.88, 12.0, .90],
    [-1.59, 12.77, 1.08], [9.7, 11.15, .78], [10.38, 11.79, 1.05],
    [13.6, 13.3, 1.12], [14.4, 13.65, .82], [22.0, 19.5, .87],
    [19.6, 21.3, 1.04], [19.2, 22.0, .69], [29.2, 25.8, .92],
  ];

  const airport = assembly(-10.0, -6.2);
  contact(airport, -.55, .62, 4.8, 1.75);
  box(airport, mats.asphalt, .65, -.006, -.77, 8.35, .06, 4.15, false);
  box(airport, mats.road, .2, .0, -2.25, 8.5, .065, .82, false);
  for (let i = -4; i <= 4; i++) box(airport, mats.markings, i * .83, .04, -2.25, .38, .012, .035, false);
  for (const x of [-3.61, 3.74]) {
    for (let i = 0; i < 5; i++) box(airport, mats.markings, x, .045, -2.55 + i * .15, .22, .012, .035, false);
  }
  box(airport, mats.wall, -.63, .7, .45, 4.55, 1.4, 1.5);
  box(airport, mats.glass, -.6, .68, 1.21, 4.37, .75, .12);
  box(airport, mats.white, -.61, 1.48, .46, 4.88, .23, 1.84);
  box(airport, mats.roof, -.45, 1.67, .37, 2.9, .2, 1.3);
  box(airport, mats.glassLight, -.45, 1.8, .36, 2.35, .085, .39);
  for (let i = 0; i <= 8; i++) {
    box(airport, mats.wall, -2.68 + i * .51, .72, 1.3, .085, .85, .10);
  }
  for (const x of [-2.65, 1.45]) {
    box(airport, mats.wall, x, .60, 1.77, .15, 1.2, .15);
    box(airport, mats.white, x, 1.24, 1.55, .77, .12, .69);
  }
  box(airport, mats.wall, 2.15, .96, .5, .48, 1.92, .52);
  box(airport, mats.glass, 2.15, 2.01, .5, .74, .40, .65);
  box(airport, mats.roof, 2.15, 2.26, .5, .84, .12, .77);

  function planeModel(x, z, turn) {
    const aircraft = new THREE.Group();
    aircraft.position.set(x, .17, z);
    aircraft.rotation.y = turn;
    airport.add(aircraft);
    const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(.15, 1.21, 5, 10), mats.white);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    aircraft.add(fuselage);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(.104, 12, 8), mats.glass);
    glass.position.set(0, .055, .51);
    glass.scale.set(1, .65, 1.5);
    aircraft.add(glass);
    for (const side of [-1, 1]) {
      const wing = box(aircraft, mats.white, side * .36, -.02, -.10, .77, .047, .27);
      wing.rotation.y = side * -.39;
      const tail = box(aircraft, mats.edge, side * .17, .055, -.57, .38, .040, .13);
      tail.rotation.y = side * -.38;
      box(aircraft, mats.edge, side * .24, -.055, .04, .12, .13, .22);
    }
    box(aircraft, mats.white, 0, .17, -.58, .045, .3, .22);
  }
  planeModel(2.78, -.85, -.56);
  planeModel(-1.73, -1.2, .83);
  car(airport, mats.white, -.23, 1.86, Math.PI / 2);
  car(airport, mats.glassLight, 1.12, 1.86, Math.PI / 2);

  const rotors = [];
  for (const [x, y, height] of [[3.7, 3.0, 1.75], [6.0, 4.55, 2.03], [8.4, 4.78, 1.66], [5.46, 1.72, 1.58]]) {
    const tower = assembly(x - .69, y, .3);
    contact(tower, 0, 0, .36, .36);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.048, .13, height, 12), mats.white);
    mast.position.y = height / 2;
    mast.castShadow = true;
    tower.add(mast);
    const footing = new THREE.Mesh(new THREE.CylinderGeometry(.26, .32, .12, 16), mats.edge);
    footing.position.y = .06;
    footing.castShadow = true;
    tower.add(footing);
    box(tower, mats.roof, 0, height + .03, .015, .22, .19, .30);
    const rotor = new THREE.Group();
    rotor.position.set(0, height + .03, .20);
    tower.add(rotor);
    for (let blade = 0; blade < 3; blade++) {
      const arm = new THREE.Group();
      arm.rotation.z = blade * Math.PI * 2 / 3;
      rotor.add(arm);
      const wing = new THREE.Mesh(unitBox, mats.white);
      wing.scale.set(.105, .85, .035);
      wing.position.y = .455;
      wing.rotation.z = .14;
      arm.add(wing);
    }
    rotors.push(rotor);
  }

  const venue = assembly(7.0, -26.0, Math.PI / 2);
  venue.scale.setScalar(1.04);

  const plaza = beveled(18.9, 11.6, .07, .46, mats.paving);
  plaza.position.set(0, -.035, -.65);
  venue.add(plaza);
  const plazaShadow = new THREE.Mesh(new THREE.PlaneGeometry(18.9, 11.6), shadows.material);
  plazaShadow.rotation.x = -Math.PI / 2;
  plazaShadow.position.set(0, .062, -.65);
  plazaShadow.receiveShadow = true;
  venue.add(plazaShadow);

  function hall(x, z, length, span, rise, featured = false) {
    contact(venue, x, z, length, span, .068);
    const walls = featured ? new THREE.Group() : venue;
    if (featured) {
      walls.userData.cutaway = true;
      venue.add(walls);
    }
    box(walls, featured ? mats.featuredWall : mats.wall, x, .66, z, length, 1.22, span);
    const roofGeometry = new THREE.BoxGeometry(length + .16, .155, span + .17, 1, 1, 16);
    const vertices = roofGeometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const across = vertices.getZ(i) / ((span + .17) / 2);
      vertices.setY(i, vertices.getY(i) + rise * (1 - across * across));
    }
    roofGeometry.computeVertexNormals();
    const roofMaterial = featured ? mats.featuredRoof.clone() : mats.roof;
    if (featured) roofMaterial.transparent = true;
    const roof = new THREE.Mesh(roofGeometry, roofMaterial);
    roof.position.set(x, 1.33, z);
    roof.castShadow = true;
    roof.receiveShadow = true;
    venue.add(roof);

    for (const face of [-1, 1]) {
      const edge = z + face * (span / 2 + .018);
      box(walls, mats.glassLight, x, .59, edge, length - .2, .43, .05);
      box(walls, featured ? mats.featuredWall : mats.edge, x, 1.23, edge, length, .075, .06, !featured);
      for (let bay = 0; bay < 12; bay++) {
        const dx = length * ((bay + .5) / 12 - .5);
        box(walls, mats.white, x + dx, .59, edge + face * .035, .047, .48, .08, false);
      }
    }
    return {roof, walls};
  }

  function connector(x, z, length, span) {
    box(venue, mats.paving, x, .079, z, length, .09, span);
    // Use a roof pane and separate walls so there is no opaque volume between halls.
    box(venue, mats.corridorGlass, x, .89, z, length, .055, span, false);
    for (const side of [-1, 1]) {
      box(venue, mats.corridorGlass, x, .49, z + side * span / 2, length, .81, .04, false);
      box(venue, mats.corridorGlass, x + side * length / 2, .49, z, .04, .81, span, false);
    }
  }

  connector(-3.0, 2.75, 1.6, 2.85);
  connector(2.74, 2.75, 1.9, 2.84);
  connector(3.25, -.45, 1.3, 5.42);

  hall(-6.25, 2.73, 5.1, 3.34, .18);
  hall(-.27, 2.73, 4.84, 3.33, .33);
  hall(5.96, 2.73, 4.9, 3.30, .19);
  const pavilionOne = {x: 5.89, z: -3.37};
  const pavilionShell = hall(pavilionOne.x, pavilionOne.z, 5.03, 3.85, .46, true);

  // The west opening spans the positions beside booths 31 through 61.
  const openingMin = -1.01;
  const openingMax = .005;
  const doorCenter = (openingMin + openingMax) / 2;
  const bridge = new THREE.Group();
  bridge.userData.cutaway = true;
  venue.add(bridge);
  const bridgeStart = -.18;
  const bridgeEnd = pavilionOne.x - 2.49;
  const bridgeCenter = (bridgeStart + bridgeEnd) / 2;
  const bridgeLength = bridgeEnd - bridgeStart;
  const bridgeWidth = .88;
  const bridgeZ = pavilionOne.z + doorCenter;
  const bridgeRail = standard(0xbacbcf);
  const bridgeDeck = standard(0xe6eeee, .78);
  box(bridge, bridgeDeck, bridgeCenter, .083, bridgeZ, bridgeLength, .147, bridgeWidth);
  const bridgeGlass = new THREE.Group();
  bridgeGlass.userData.cutaway = true;
  bridge.add(bridgeGlass);
  box(bridgeGlass, mats.corridorGlass, bridgeCenter, .69, bridgeZ, bridgeLength, .032, bridgeWidth, false);
  for (const side of [-1, 1]) {
    const z = bridgeZ + side * bridgeWidth / 2;
    box(bridge, bridgeRail, bridgeCenter, .17, z, bridgeLength, .055, .033, false);
    box(bridgeGlass, mats.corridorGlass, bridgeCenter, .43, z, bridgeLength, .49, .024, false);
    box(bridgeGlass, bridgeRail, bridgeCenter, .688, z, bridgeLength, .034, .038, false);
    for (let x = bridgeStart + .13; x < bridgeEnd; x += .44) {
      box(bridgeGlass, bridgeRail, x, .43, z, .028, .51, .035, false);
    }
  }


  const congressShape = new THREE.Shape();
  congressShape.moveTo(-2.67, -.80);
  congressShape.quadraticCurveTo(-2.90, .04, -2.35, .47);
  congressShape.lineTo(-.40, 1.60);
  congressShape.quadraticCurveTo(.07, 1.88, .60, 1.60);
  congressShape.lineTo(2.40, .58);
  congressShape.quadraticCurveTo(2.75, .31, 2.62, -.12);
  congressShape.lineTo(2.12, -1.55);
  congressShape.quadraticCurveTo(1.96, -1.96, 1.48, -1.96);
  congressShape.lineTo(-1.76, -1.88);
  congressShape.quadraticCurveTo(-2.23, -1.85, -2.40, -1.54);
  congressShape.closePath();

  function congressTier(height, y, material, scale = 1) {
    const geometry = new THREE.ExtrudeGeometry(congressShape, {
      depth: height, bevelEnabled: true, bevelSize: .11, bevelThickness: .06,
      bevelSegments: 2, steps: 1, curveSegments: 6,
    });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(-1.97, y, -3.75);
    mesh.rotation.y = -.10;
    mesh.scale.set(scale, 1, scale);
    mesh.castShadow = mesh.receiveShadow = true;
    venue.add(mesh);
  }
  congressTier(.49, .12, mats.glass);
  contact(venue, -1.97, -3.75, 4.6, 2.85, .068);
  congressTier(.73, .59, mats.wall);
  congressTier(.16, 1.29, mats.roof, 1.045);
  congressTier(.095, 1.46, mats.white, .72);
  box(venue, mats.white, -2.58, .66, -1.83, 2.65, .76, .48);
  for (let bay = 0; bay < 10; bay++) {
    box(venue, mats.glass, -3.7 + bay * .247, .64, -1.57, .046, .48, .037, false);
  }

  const entryX = 1.9;
  const entryZ = -5.12;
  box(venue, mats.glass, entryX, .46, -4.63, 1.66, .83, .85);
  box(venue, mats.white, entryX, .99, -4.86, 1.83, .15, 1.0);
  box(venue, mats.red, entryX, .96, -5.37, 1.74, .095, .06, false);
  for (const [x, z] of [[-8.2, 4.7], [-6.8, 4.7], [-4.8, 4.7], [4.5, 4.7], [6.7, 4.6], [8.4, 4.5], [-7.9, -4.4]]) {
    tree(venue, x, z, .68);
  }
  for (let slot = 0; slot < 11; slot++) {
    box(venue, mats.markings, -7.8 + slot * .43, .053, -4.65, .023, .008, .55, false);
  }
  car(venue, mats.white, -6.62, -4.64, 0);
  car(venue, mats.glassLight, -4.86, -4.65, 0);

  function batchBoxes() {
    scene.updateMatrixWorld(true);
    const sets = new Map();
    for (const mesh of staticBoxes) {
      const key = mesh.material.id + "-" + mesh.castShadow;
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(mesh);
    }
    for (const group of sets.values()) {
      const sample = group[0];
      const batch = new THREE.InstancedMesh(unitBox, sample.material, group.length);
      batch.castShadow = sample.castShadow;
      batch.receiveShadow = sample.receiveShadow;
      for (const [index, mesh] of group.entries()) {
        batch.setMatrixAt(index, mesh.matrixWorld);
        mesh.removeFromParent();
      }
      batch.computeBoundingSphere();
      scene.add(batch);
    }
  }
  const venuePath = (x, z, height = .11) => venue.localToWorld(new THREE.Vector3(x, height, z));
  const threshold = venuePath(entryX, entryZ - .29);
  const arrivalX = threshold.x - 5.3;
  const trunkX = 6.4 + cityShift;
  const mergeZ = 15.6;
  const roadWidth = .69;
  const roadFootprints = [];
  const lineCore = unlit(0xff4456);
  const lineGlow = new THREE.MeshBasicMaterial({
    color: 0xff6173, opacity: .24, transparent: true, depthWrite: false, toneMapped: false,
  });
  const lineShadow = new THREE.MeshBasicMaterial({
    color: 0x76909f, opacity: .29, transparent: true, depthWrite: false, toneMapped: false,
  });

  function alignedSegment(a, b) {
    const alongX = Math.abs(a.x - b.x) > .0001;
    const length = Math.abs(alongX ? a.x - b.x : a.z - b.z);
    return {alongX, length};
  }

  function road(points) {
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1];
      const b = points[index];
      const {alongX, length} = alignedSegment(a, b);
      if (length > .0001) {
        const x = (a.x + b.x) / 2;
        const z = (a.z + b.z) / 2;
        const width = alongX ? length + roadWidth : roadWidth;
        const depth = alongX ? roadWidth : length + roadWidth;
        box(scene, mats.road, x, .016, z, width, .025, depth, false);
        roadFootprints.push({x, z, width, depth});
      }
    }
  }

  const strokeLayers = [
    {material: lineShadow, width: .165, y: .067, offset: .10},
    {material: lineGlow, width: .158, y: .144, offset: 0},
    {material: lineCore, width: .096, y: .153, offset: 0},
  ];
  const streetStrokes = new Map();

  function trace(points) {
    const segments = [];
    let distance = 0;
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1];
      const b = points[index];
      const {alongX, length} = alignedSegment(a, b);
      if (length < .0001) continue;
      const fixed = alongX ? a.z : a.x;
      const axisKey = (alongX ? "x:" : "z:") + fixed.toFixed(4);
      if (!streetStrokes.has(axisKey)) streetStrokes.set(axisKey, {alongX, fixed, spans: [], strips: []});
      const start = alongX ? a.x : a.z;
      const direction = Math.sign((alongX ? b.x : b.z) - start);
      segments.push({street: streetStrokes.get(axisKey), start, direction, length, distance});
      distance += length;
    }
    return {
      draw(from, to) {
        if (from >= to) return;
        for (const segment of segments) {
          const start = Math.max(0, from * distance - segment.distance);
          const end = Math.min(segment.length, to * distance - segment.distance);
          if (end <= start) continue;
          const a = segment.start + start * segment.direction;
          const b = segment.start + end * segment.direction;
          segment.street.spans.push([Math.min(a, b), Math.max(a, b)]);
        }
      },
    };
  }

  function paintTraffic(draw) {
    for (const street of streetStrokes.values()) street.spans.length = 0;
    draw();
    for (const {alongX, fixed, spans, strips} of streetStrokes.values()) {
      const merged = [];
      spans.sort((a, b) => a[0] - b[0]);
      for (const span of spans) {
        const last = merged.at(-1);
        if (last && span[0] <= last[1] + .0001) last[1] = Math.max(last[1], span[1]);
        else merged.push(span);
      }
      for (const [index, [start, end]] of merged.entries()) {
        strips[index] ??= strokeLayers.map(({material, y}) => {
          const mesh = new THREE.Mesh(unitBox, material);
          mesh.position.y = y;
          scene.add(mesh);
          return mesh;
        });
        const midpoint = (start + end) / 2;
        strips[index].forEach((mesh, layer) => {
          const {width, offset} = strokeLayers[layer];
          const span = end - start + width;
          mesh.visible = true;
          mesh.position.x = (alongX ? midpoint : fixed) + offset;
          mesh.position.z = (alongX ? fixed : midpoint) + offset;
          mesh.scale.set(alongX ? span : width, .01, alongX ? width : span);
        });
      }
      for (let index = merged.length; index < strips.length; index++) {
        strips[index].forEach((mesh) => {mesh.visible = false;});
      }
    }
  }

  const xy = (x, z) => new THREE.Vector3(x, 0, z);
  const arterial = [xy(trunkX, -8 + cityShift), xy(trunkX, mergeZ), xy(arrivalX, mergeZ),
    xy(arrivalX, threshold.z), threshold];
  road(arterial);

  const blockEnds = new Map();
  for (const [x, , , , , , , streetZ] of city) {
    blockEnds.set(streetZ, Math.max(x, blockEnds.get(streetZ) ?? trunkX));
  }
  for (const [z, x] of blockEnds) road([xy(trunkX, z), xy(x, z)]);
  for (const x of [12.05 + cityShift, 17.45 + cityShift]) {
    road([xy(x, -8 + cityShift), xy(x, 5.5 + cityShift)]);
  }

  const approach = [xy(trunkX, mergeZ), xy(arrivalX, mergeZ), xy(arrivalX, threshold.z), threshold];
  const routes = city.map(([x, z, , depth, , , , streetZ]) => {
    const start = xy(x, z + Math.sign(streetZ - z) * (depth / 2 + .18));
    const junction = xy(x, streetZ);
    road([start, junction]);
    return trace([start, junction, xy(trunkX, streetZ), ...approach]);
  });

  const terminal = airport.localToWorld(new THREE.Vector3(-.7, 0, 1.66));
  const airportJunction = xy(trunkX, terminal.z);
  road([terminal, airportJunction]);
  routes.push(trace([terminal, airportJunction, ...approach]));
  for (const [x, z, height] of sceneryTrees) {
    const onVerge = roadFootprints.some((road) => Math.abs(x - road.x) < road.width / 2 + .22 &&
      Math.abs(z - road.z) < road.depth / 2 + .22);
    if (!onVerge) tree(scene, x, z, height);
  }
  batchBoxes();

  const surroundings = [
    ...venue.children.filter((object) => object !== pavilionShell.roof && object !== pavilionShell.walls && object !== bridge),
    ...scene.children.filter((object) => object.isInstancedMesh),
  ];
  const pavilionInside = new THREE.Group();
  pavilionInside.position.set(pavilionOne.x, 0, pavilionOne.z);
  pavilionInside.userData.cutaway = true;
  pavilionInside.visible = false;
  venue.add(pavilionInside);
  const platform = beveled(5.30, 4.11, .098, .14, standard(0xd8e2e4), .026);
  platform.position.y = .024;
  pavilionInside.add(platform);
  const interiorFloor = beveled(5.13, 3.96, .029, .115, unlit(0xf5f7f4), .009);
  interiorFloor.position.y = .134;
  pavilionInside.add(interiorFloor);
  const planShadow = contactMaterial.clone();
  planShadow.opacity = .55;
  contact(pavilionInside, 0, 0, 5.30, 4.12, .048, planShadow);

  function continuousWall(y, height, material, offset = 0) {
    const shape = new THREE.Shape();
    const x = 2.53 + offset;
    const z = 1.93 + offset;
    const thickness = .058 + offset * 2;
    const radius = .10;
    const insideX = x - thickness;
    const insideZ = z - thickness;
    const r = Math.max(.024, radius - thickness);
    const line = (px, pz) => shape.lineTo(px, -pz);
    const corner = (cx, cz, px, pz) => shape.quadraticCurveTo(cx, -cz, px, -pz);

    shape.moveTo(-x, -openingMin);
    line(-x, -z + radius);
    corner(-x, -z, -x + radius, -z);
    line(x - radius, -z);
    corner(x, -z, x, -z + radius);
    line(x, z - radius);
    corner(x, z, x - radius, z);
    line(-x + radius, z);
    corner(-x, z, -x, z - radius);
    line(-x, openingMax);
    line(-insideX, openingMax);
    line(-insideX, insideZ - r);
    corner(-insideX, insideZ, -insideX + r, insideZ);
    line(insideX - r, insideZ);
    corner(insideX, insideZ, insideX, insideZ - r);
    line(insideX, -insideZ + r);
    corner(insideX, -insideZ, insideX - r, -insideZ);
    line(-insideX + r, -insideZ);
    corner(-insideX, -insideZ, -insideX, -insideZ + r);
    line(-insideX, openingMin);
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {depth: height, bevelEnabled: false, steps: 1, curveSegments: 8});
    geometry.rotateX(-Math.PI / 2);
    const wall = new THREE.Mesh(geometry, material);
    wall.position.y = y;
    pavilionInside.add(wall);
  }

  continuousWall(.157, .141, standard(0xcdd9dc));
  continuousWall(.297, .023, standard(0xf0f4f3), .003);
  const planCorridor = new THREE.Mesh(new THREE.PlaneGeometry(bridgeLength, .68),
    new THREE.MeshBasicMaterial({color: 0x789393, transparent: true, opacity: .33, depthWrite: false, toneMapped: false}));
  planCorridor.rotation.x = -Math.PI / 2;
  planCorridor.position.set(bridgeCenter - pavilionOne.x, .174, doorCenter);
  pavilionInside.add(planCorridor);

  const entryCanvas = document.createElement("canvas");
  entryCanvas.width = entryCanvas.height = 128;
  const entryInk = entryCanvas.getContext("2d");
  entryInk.fillStyle = "#f7faf7";
  entryInk.beginPath();
  entryInk.roundRect(5, 5, 118, 118, 30);
  entryInk.fill();
  entryInk.strokeStyle = "#294e4e";
  entryInk.lineWidth = 6;
  entryInk.lineCap = "round";
  entryInk.lineJoin = "round";
  entryInk.beginPath();
  entryInk.moveTo(65, 39);
  entryInk.lineTo(89, 39);
  entryInk.lineTo(89, 89);
  entryInk.lineTo(65, 89);
  entryInk.moveTo(37, 64);
  entryInk.lineTo(73, 64);
  entryInk.moveTo(62, 53);
  entryInk.lineTo(73, 64);
  entryInk.lineTo(62, 75);
  entryInk.stroke();
  const entryTexture = new THREE.CanvasTexture(entryCanvas);
  entryTexture.colorSpace = THREE.SRGBColorSpace;
  const entry = new THREE.Mesh(new THREE.PlaneGeometry(.32, .32),
    new THREE.MeshBasicMaterial({map: entryTexture, transparent: true, depthWrite: false, toneMapped: false}));
  entry.rotation.x = -Math.PI / 2;
  entry.position.set(-2.83, .178, doorCenter);
  pavilionInside.add(entry);

  const planting = new THREE.Group();
  planting.userData.cutaway = true;
  pavilionInside.add(planting);
  const treeShadowCanvas = document.createElement("canvas");
  treeShadowCanvas.width = treeShadowCanvas.height = 64;
  const treeInk = treeShadowCanvas.getContext("2d");
  const fade = treeInk.createRadialGradient(32, 32, 0, 32, 32, 31);
  fade.addColorStop(0, "rgba(79, 106, 106, .28)");
  fade.addColorStop(.49, "rgba(79, 106, 106, .14)");
  fade.addColorStop(1, "rgba(79, 106, 106, 0)");
  treeInk.fillStyle = fade;
  treeInk.fillRect(0, 0, 64, 64);
  const treeShadowMap = new THREE.CanvasTexture(treeShadowCanvas);
  treeShadowMap.colorSpace = THREE.SRGBColorSpace;
  const treeShadow = new THREE.MeshBasicMaterial({
    map: treeShadowMap, transparent: true, depthWrite: false, toneMapped: false,
  });
  for (const [x, z, size] of [
    [-2.93, -1.40, .34], [-2.89, 1.19, .31], [-3.13, 1.45, .23],
    [2.87, -1.31, .32], [3.10, -1.66, .24], [2.92, 1.44, .43], [3.14, 1.73, .28],
  ]) {
    tree(planting, x, z, size, size * .65, false);
    const shade = new THREE.Mesh(contactPlane, treeShadow);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(x + .027, .039, z + .07);
    shade.scale.set(size * 1.36, size * 1.47, 1);
    planting.add(shade);
  }

  const planWidth = 5.03;
  const planDepth = 3.85;
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 2048;
  labelCanvas.height = 1568;
  const labels = labelCanvas.getContext("2d");
  labels.textAlign = "center";
  labels.textBaseline = "middle";
  const boothSurfaces = [];
  const boothPositions = new Map();
  const stallSide = .191;
  const boothGeometry = beveled(stallSide, stallSide, .029, .011, mats.wall, .005).geometry;
  const dividerGeometry = beveled(.167, .010, .095, .0032, mats.wall, .0028).geometry;
  const counterGeometry = beveled(.055, .037, .046, .007, mats.wall, .0035).geometry;
  const snow = new THREE.Color(0xf5f7f4);
  const counterMaterial = standard(0xf0eee7);
  const boothShadowGeometry = new THREE.PlaneGeometry(.47, .47).rotateX(-Math.PI / 2);
  const boothShadowMaterial = contactMaterial.clone();
  boothShadowMaterial.opacity = .48;
  const transform = new THREE.Group();
  const labelVertices = [];
  const labelUV = [];
  const labelIndices = [];
  const boothBatches = [];
  let hoveredBooth = null;
  let selectedBooth = null;
  let focusZoom = 0;
  const focusPoint = new THREE.Vector3();
  const flightPoint = new THREE.Vector3();
  const pan = new THREE.Vector3();
  const panTarget = new THREE.Vector3();
  const dragAxis = new THREE.Vector3();

  function boothPosition(number) {
    const col = (number - 1) % 15;
    const row = Math.floor((number - 1) / 15);
    return {
      x: (col - 7) * .277 + (Math.floor(col / 5) - 1) * .165,
      z: (row - 4.5) * .294 + (Math.floor(row / 2) - 2) * .112,
    };
  }

  function at(x, y, z, turn = 0, scale = 1) {
    transform.position.set(x, y, z);
    transform.rotation.y = turn;
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    return transform.matrix;
  }

  function labelPosition(x, z) {
    return [(x / planWidth + .5) * labelCanvas.width, (z / planDepth + .5) * labelCanvas.height];
  }

  function writeLabel(buffer, index, x, z, scale = 1, y = .215) {
    const dx = .082 * scale;
    const dz = .061 * scale;
    buffer.set([x - dx, y, z - dz, x - dx, y, z + dz, x + dx, y, z + dz, x + dx, y, z - dz], index);
  }

  function registerLabel(x, z) {
    const index = labelVertices.length / 3;
    const data = new Float32Array(12);
    writeLabel(data, 0, x, z);
    labelVertices.push(...data);
    for (let i = 0; i < data.length; i += 3) {
      labelUV.push(.5 + data[i] / planWidth, .5 - data[i + 2] / planDepth);
    }
    labelIndices.push(index, index + 1, index + 2, index, index + 2, index + 3);
    return index * 3;
  }

  function positionBooth(record) {
    const {index, base, dividers, counters, shade, pose} = record;
    const {x, z, scale, lift} = pose;
    shade.setMatrixAt(index, at(x + .024, .176, z + .034, 0, scale));
    base.setMatrixAt(index, at(x, .177 + lift, z, 0, scale));
    dividers.setMatrixAt(index * 2, at(x, .199 + lift, z - .079 * scale, 0, scale));
    dividers.setMatrixAt(index * 2 + 1, at(x - .077 * scale, .199 + lift, z, Math.PI / 2, .68 * scale));
    counters.setMatrixAt(index, at(x + .045 * scale, .199 + lift, z - .026 * scale, 0, scale));
  }

  for (const [status, {color}] of Object.entries(boothStatuses)) {
    const matching = booths.filter((booth) => booth.status === status);
    const accent = new THREE.Color(color);
    const baseMaterial = standard(accent.clone().lerp(snow, .33), .73, 0);
    const partitionMaterial = standard(accent, .66, 0);
    const base = new THREE.InstancedMesh(boothGeometry, baseMaterial, matching.length);
    const dividers = new THREE.InstancedMesh(dividerGeometry, partitionMaterial, matching.length * 2);
    const counters = new THREE.InstancedMesh(counterGeometry, counterMaterial, matching.length);
    const shade = new THREE.InstancedMesh(boothShadowGeometry, boothShadowMaterial, matching.length);
    base.userData.booths = matching;
    boothSurfaces.push(base);
    pavilionInside.add(shade, base, dividers, counters);
    boothBatches.push(shade, base, dividers, counters);
    for (const [index, booth] of matching.entries()) {
      const {x, z} = boothPosition(booth.number);
      const label = registerLabel(x + .01, z + .040);
      const record = {x, z, index, base, dividers, counters, shade, label, pose: {x, z, scale: 1, lift: 0}};
      boothPositions.set(booth.number, record);
      positionBooth(record);
      labels.font = "620 26px system-ui";
      labels.fillStyle = "#344950";
      labels.fillText(booth.number, ...labelPosition(x + .01, z + .040));
    }
    for (const mesh of [base, dividers, counters, shade]) {
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += .25;
    }
  }

  const lockedBase = standard(0xd4d9dc);
  for (const number of closedPositions) {
    const {x, z} = boothPosition(number);
    const tile = new THREE.Mesh(boothGeometry, lockedBase);
    tile.position.set(x, .177, z);
    pavilionInside.add(tile);
    registerLabel(x, z);
    const [px, py] = labelPosition(x, z - .021);
    labels.strokeStyle = "#606d76";
    labels.fillStyle = "#606d76";
    labels.lineWidth = 4;
    labels.beginPath();
    labels.arc(px, py - 5, 9, Math.PI, 0);
    labels.stroke();
    labels.fillRect(px - 13, py - 5, 26, 21);
    labels.font = "620 26px system-ui";
    labels.fillText(number, px, py + 23);
  }
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  const labelGeometry = new THREE.BufferGeometry();
  labelGeometry.setAttribute("position", new THREE.Float32BufferAttribute(labelVertices, 3));
  labelGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(labelUV, 2));
  labelGeometry.setIndex(labelIndices);
  const numberLayer = new THREE.Mesh(labelGeometry,
    new THREE.MeshBasicMaterial({map: labelTexture, transparent: true, depthWrite: false, toneMapped: false}));
  numberLayer.frustumCulled = false;
  pavilionInside.add(numberLayer);

  function animateBooths(delta) {
    const hover = selectedBooth ? null : hoveredBooth;
    const mix = motionReduced ? 1 : 1 - Math.exp(-13 * delta);
    let changed = false;
    for (const record of boothPositions.values()) {
      const dx = record.x - (hover?.x ?? record.x);
      const dz = record.z - (hover?.z ?? record.z);
      const distance = Math.hypot(dx, dz);
      const push = hover && distance > .001 ? .079 * (1 - THREE.MathUtils.smoothstep(distance, .18, .64)) / distance : 0;
      const enlarged = record === hover;
      const next = {x: record.x + dx * push, z: record.z + dz * push, scale: enlarged ? 1.21 : 1, lift: enlarged ? .041 : 0};
      let moving = false;
      for (const key of Object.keys(next)) {
        const difference = next[key] - record.pose[key];
        if (difference === 0) continue;
        record.pose[key] = Math.abs(difference) < .0003 ? next[key] : record.pose[key] + difference * mix;
        moving = true;
      }
      if (!moving) continue;
      changed = true;
      positionBooth(record);
      const {x, z, scale, lift} = record.pose;
      writeLabel(labelGeometry.attributes.position.array, record.label, x + .01 * scale, z + .040 * scale,
        scale, .215 + lift + (scale - 1) * .041);
    }
    if (changed) {
      for (const mesh of boothBatches) mesh.instanceMatrix.needsUpdate = true;
      labelGeometry.attributes.position.needsUpdate = true;
    }
  }

  const highlight = new THREE.Group();
  highlight.userData.cutaway = true;
  highlight.visible = false;
  pavilionInside.add(highlight);
  const outline = unlit(0x194752);
  for (const side of [-1, 1]) {
    box(highlight, outline, side * .116, .19, 0, .018, .028, .246, false);
    box(highlight, outline, 0, .19, side * .116, .246, .028, .018, false);
  }

  const hitTest = new THREE.Raycaster();
  const closeEye = new THREE.Vector3(25.5, 44, 0);
  const viewEye = eye.clone();
  const hallCenter = venue.localToWorld(new THREE.Vector3(pavilionOne.x, .18, pavilionOne.z - .48));
  flightPoint.copy(hallCenter);
  const venuePin = venuePath(pavilionOne.x, pavilionOne.z, 2.65);
  const projected = new THREE.Vector3();
  let width, height, progress = 0, inside = 0;
  let cutaway = false;
  let motionReduced = false;
  let allRoutes = false;
  let allSince = null;
  let idleSince = null;
  let lastBeat = -1;
  let activeRoute = -1;
  let lastCity = -1;
  let lastDraw = -2;

  const pointer = new THREE.Vector3();
  const dotPointer = new THREE.Vector3();
  const cameraDrift = new THREE.Vector3();
  const dotOrigin = new THREE.Vector3();
  const dotTransform = new THREE.Group();
  const dotSpacing = .49;
  const dotGrid = 15;
  const dotMaterial = new THREE.MeshBasicMaterial({
    color: 0xc3f2ff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  });
  const dots = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1, 1, .012, 14), dotMaterial, dotGrid * dotGrid,
  );
  dots.frustumCulled = false;
  dots.visible = false;
  scene.add(dots);
  let pointerVisible = false;
  let pointerFade = 0;
  let lastTime = null;

  function updateDots(delta) {
    pointerFade = THREE.MathUtils.damp(pointerFade, pointerVisible && !motionReduced && inside < .16 ? 1 : 0, 11, delta);
    dotMaterial.opacity = .83 * pointerFade;
    dots.visible = pointerFade > .015;
    if (!dots.visible) return;

    dotPointer.x = THREE.MathUtils.damp(dotPointer.x, pointer.x, 13, delta);
    dotPointer.y = THREE.MathUtils.damp(dotPointer.y, pointer.y, 13, delta);
    dotOrigin.set(dotPointer.x, dotPointer.y, -1).unproject(camera);
    dotOrigin.addScaledVector(viewEye, -dotOrigin.y / viewEye.y);
    const xCell = Math.round(dotOrigin.x / dotSpacing);
    const zCell = Math.round(dotOrigin.z / dotSpacing);
    let dot = 0;
    const half = (dotGrid - 1) / 2;
    for (let row = -half; row <= half; row++) {
      for (let column = -half; column <= half; column++) {
        const x = (xCell + column) * dotSpacing;
        const z = (zCell + row) * dotSpacing;
        const distance = Math.hypot(x - dotOrigin.x, z - dotOrigin.z);
        const radius = .09 * (1 - THREE.MathUtils.smoothstep(distance, .48, 3.4));
        dotTransform.position.set(x, .052, z);
        dotTransform.scale.set(radius, 1, radius);
        dotTransform.updateMatrix();
        dots.setMatrixAt(dot++, dotTransform.matrix);
      }
    }
    dots.instanceMatrix.needsUpdate = true;
  }

  function moveLabel(point, opacity, time) {
    venueLabel.hidden = opacity <= .02;
    venueLabel.inert = opacity < .5;
    if (venueLabel.hidden) return;
    projected.copy(point).project(camera);
    const x = (projected.x * .5 + .5) * width;
    const float = motionReduced ? 0 : Math.sin(time * 1.65) * 3.5;
    const y = (.5 - projected.y * .5) * height + float;
    venueLabel.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    venueLabel.style.opacity = opacity;
  }

  function renderTraffic(time) {
    if (allRoutes) {
      idleSince = null;
      allSince ??= time;
      const fraction = motionReduced ? 1 : THREE.MathUtils.clamp((time - allSince) / 1.55, .015, 1);
      if (fraction !== lastDraw) paintTraffic(() => routes.forEach((route) => route.draw(0, fraction)));
      lastDraw = fraction;
      return;
    }

    if (idleSince == null) {
      idleSince = time;
      lastBeat = -1;
    }
    allSince = null;
    lastDraw = -2;
    const elapsed = time - idleSince;
    const beat = Math.floor(elapsed / 2);
    if (beat !== lastBeat) {
      if (beat % 3 === 2) {
        activeRoute = routes.length - 1;
      } else {
        const count = routes.length - 1 - Number(lastCity >= 0);
        const next = Math.floor(Math.random() * count);
        lastCity = lastCity >= 0 && next >= lastCity ? next + 1 : next;
        activeRoute = lastCity;
      }
      lastBeat = beat;
    }
    const head = motionReduced ? 0 : Math.min(1, (elapsed - beat * 2) / 1.92);
    paintTraffic(() => routes[activeRoute]?.draw(Math.max(0, head - .32), head));
  }

  function frame(milliseconds = 0) {
    const time = milliseconds / 1000;
    const delta = lastTime == null ? 0 : THREE.MathUtils.clamp(time - lastTime, 0, .06);
    lastTime = time;
    const mix = progress * progress * (3 - 2 * progress);
    const targetX = pointerVisible && !motionReduced ? pointer.x * .40 : 0;
    const targetY = pointerVisible && !motionReduced ? pointer.y * .28 : 0;
    cameraDrift.x = THREE.MathUtils.damp(cameraDrift.x, targetX, 4.5, delta);
    cameraDrift.y = THREE.MathUtils.damp(cameraDrift.y, targetY, 4.5, delta);
    const zoom = THREE.MathUtils.smoothstep(inside, 0, 1);
    const center = groundAt(1.0 * mix + cameraDrift.x * (1 - zoom), -24.8 * mix + cameraDrift.y * (1 - zoom));
    center.lerp(hallCenter, zoom);
    focusZoom = motionReduced ? Number(Boolean(selectedBooth)) : THREE.MathUtils.damp(focusZoom, selectedBooth ? 1 : 0, 4.8, delta);
    if (selectedBooth) flightPoint.lerp(focusPoint, motionReduced ? 1 : 1 - Math.exp(-5.1 * delta));
    pan.lerp(panTarget, motionReduced ? 1 : 1 - Math.exp(-24 * delta));
    center.lerp(flightPoint, zoom * focusZoom).addScaledVector(pan, zoom);
    viewEye.copy(eye).lerp(closeEye, zoom);
    const opening = THREE.MathUtils.smoothstep(inside, .25, .77);
    const open = opening > .42;
    if (open !== cutaway) {
      cutaway = open;
      pavilionShell.walls.visible = !open;
      pavilionInside.visible = open;
      bridge.visible = !open;
      for (const object of surroundings) object.visible = !open;
      if (open) {
        paintTraffic(() => {});
        lastDraw = -2;
      }
      pavilionShell.roof.castShadow = !open;
      renderer.shadowMap.needsUpdate = true;
    }
    base.material.color.copy(exteriorGround).lerp(planGround, THREE.MathUtils.smoothstep(inside, .30, .83));
    const roof = pavilionShell.roof;
    roof.position.y = 1.33 + opening * 1.45;
    roof.material.opacity = 1 - opening;
    roof.visible = opening < .998;

    const planViewWidth = Math.max(8.76, 5.51 * width / height) / (1 + focusZoom);
    const viewWidth = THREE.MathUtils.lerp(35, planViewWidth, zoom);
    const halfHeight = viewWidth / (width / height) / 2;
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    camera.position.copy(center).add(viewEye);
    camera.lookAt(center);
    camera.updateMatrixWorld();

    if (open) animateBooths(delta);
    else renderTraffic(time);
    updateDots(delta);
    rotors.forEach((rotor, index) => {
      rotor.rotation.z = index * .71 + (motionReduced ? 0 : time * (.42 + index * .035));
    });
    moveLabel(venuePin, THREE.MathUtils.smoothstep(progress, .69, .91) * (1 - THREE.MathUtils.smoothstep(inside, 0, .25)), time);
    renderer.render(scene, camera);
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    renderer.shadowMap.needsUpdate = true;
    frame(performance.now());
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    setProgress(value, zoom) {
      progress = value;
      inside = zoom;
      allRoutes = value >= (allRoutes ? .70 : .77);
      if (motionReduced) frame();
    },
    panBooths(dx, dy) {
      if (!selectedBooth || inside < .86 || !width) return;
      const unitsPerPixel = (camera.right - camera.left) / width;
      panTarget.addScaledVector(dragAxis.setFromMatrixColumn(camera.matrixWorld, 0), -dx * unitsPerPixel);
      panTarget.addScaledVector(dragAxis.setFromMatrixColumn(camera.matrixWorld, 1), dy * unitsPerPixel);
      if (panTarget.lengthSq() > 16) panTarget.setLength(4);
      if (motionReduced) frame();
    },
    pickBooth(x, y) {
      if (inside < .86) return null;
      hitTest.setFromCamera({x, y}, camera);
      const hit = hitTest.intersectObjects(boothSurfaces, false)[0];
      return hit ? hit.object.userData.booths[hit.instanceId] : null;
    },
    hoverBooth(number) {
      hoveredBooth = boothPositions.get(number) ?? null;
      if (motionReduced) frame();
    },
    selectBooth(number) {
      const position = boothPositions.get(number);
      hoveredBooth = null;
      if (position !== selectedBooth) panTarget.set(0, 0, 0);
      if (position && focusZoom < .01) flightPoint.copy(hallCenter);
      selectedBooth = position ?? null;
      if (position) {
        focusPoint.copy(pavilionInside.localToWorld(new THREE.Vector3(position.x, .20, position.z)));
      }
      highlight.visible = Boolean(position);
      if (position) highlight.position.set(position.x, 0, position.z);
      if (motionReduced) frame();
    },
    setPointer(x, y) {
      pointer.set(x, y, 0);
      if (!pointerVisible) dotPointer.copy(pointer);
      pointerVisible = true;
    },
    clearPointer() {
      pointerVisible = false;
    },
    setMotion({visible, reduced}) {
      motionReduced = reduced;
      if (reduced) {
        cameraDrift.set(0, 0, 0);
        pointerFade = 0;
      }
      renderer.setAnimationLoop(visible && !reduced ? frame : null);
      if (visible && reduced) frame();
    },
  };
}
