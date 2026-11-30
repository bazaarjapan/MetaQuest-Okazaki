// Body and head boxes use meters. Limb boxes use the animated limb's unit cube.
// Every detail can be drawn in the avatar's existing cube batch.
export function avatarDetailBlocks(design, { hair, accent }) {
  const details = [];
  const add = (head, color, size, position, close = false, angle = 0) =>
    details.push({ head, color, size, position, close, angle });
  const hairBox = (size, position, angle) => add(true, hair, size, position, false, angle);
  const eye = (color, size, x, y, z = -.222, angle = 0) =>
    add(true, color, [...size, .012], [x, y, z], true, angle);
  const cloth = (color, size, x, y, z = -.154, angle = 0, close = false) =>
    add(false, color, [...size, .016], [x, y, z], close, angle);
  const skirtBand = (color, width, depth, top, hem) =>
    add(false, color, [width, top - hem, depth], [0, (top + hem) / 2, 0]);
  const limb = (target, color, size, position, close = false) =>
    details.push({ target, color, size, position, close, angle: 0 });
  const sleeves = (color, cuff) => {
    for (const target of ["left-arm", "right-arm"]) {
      limb(target, color, [1.05, .67, 1.04], [0, .177, 0]);
      limb(target, cuff, [1.08, .092, 1.06], [0, -.143, 0], true);
    }
  };
  const ink = 0x302835, mineral = 0x203243, light = 0xf4e4c5, brass = 0xe8b755;

  if (!["classic", "afro", "undercut", "bald", "giant-afro", "mohawk", "giant-mohawk"].includes(design.hairStyle)) {
    hairBox([.447, .105, .445], [0, .176, .005]);
  }
  switch (design.hairStyle) {
    case "crop":
      hairBox([.32, .058, .36], [0, .237, .024]);
      hairBox([.421, .085, .053], [0, .096, .198]);
      break;
    case "swept":
      hairBox([.36, .102, .408], [-.044, .222, .01], .08);
      hairBox([.235, .088, .079], [-.096, .133, -.207], .22);
      hairBox([.069, .139, .35], [.183, .096, .031]);
      break;
    case "bob":
    case "pony":
      hairBox([.435, design.hairStyle === "bob" ? .339 : .19, .074], [0, .019, .193]);
      for (const sign of [-1, 1]) hairBox([.09, design.hairStyle === "bob" ? .31 : .16, .381],
        [sign * .185, design.hairStyle === "bob" ? .028 : .076, .008]);
      if (design.hairStyle === "pony") {
        add(true, accent, [.13, .14, .12], [0, .077, .247]);
        hairBox([.18, .28, .085], [0, -.085, .30], -.14);
      }
      hairBox([.34, .064, .055], [0, .15, -.207]);
      break;
    case "buns":
      for (const sign of [-1, 1]) {
        hairBox([.17, .16, .18], [.201 * sign, .204, .065], sign * .18);
        hairBox([.101, .056, .14], [.21 * sign, .138, .06]);
      }
      hairBox([.31, .075, .058], [-.034, .142, -.208], .12);
      break;
    case "spikes":
      for (let i = 0; i < 4; i++) hairBox([.095, .205 - i * .019, .222],
        [-.14 + i * .081, .232, .017], -.36);
      break;
    case "curls":
      for (let i = 0; i < 5; i++) hairBox([.109, .112, .10], [-.171 + i * .085, .202 + (i % 2) * .026, -.199], i % 2 ? .2 : -.15);
      for (const sign of [-1, 1]) hairBox([.098, .11, .36], [sign * .196, .129, .013]);
      break;
    case "long":
      hairBox([.424, .28, .08], [0, .046, .188]);
      for (const side of [-1, 1]) {
        hairBox([.098, .22, .35], [side * .205, .06, .018], side * .08);
        hairBox([.083, .252, .162], [side * .229, -.14, .064], side * .085);
      }
      hairBox([.347, .174, .077], [0, -.122, .18]);
      hairBox([.272, .069, .078], [-.051, .148, -.204], .19);
      break;
    case "twin-tails":
      hairBox([.387, .180, .095], [0, .085, .184]);
      hairBox([.344, .071, .065], [-.017, .145, -.208], .10);
      for (const side of [-1, 1]) {
        hairBox([.105, .141, .227], [side * .183, .098, .103], side * .14);
        add(true, accent, [.091, .087, .108], [side * .230, .111, .151], false, side * .14);
        hairBox([.154, .161, .159], [side * .292, .076, .166], side * .30);
        hairBox([.116, .225, .141], [side * .307, -.079, .181], side * .16);
        hairBox([.093, .082, .115], [side * .315, -.215, .195], side * .19);
      }
      break;
    case "braids":
      hairBox([.383, .185, .085], [0, .069, .185]);
      hairBox([.334, .067, .069], [0, .153, -.206]);
      for (const side of [-1, 1]) {
        hairBox([.112, .162, .143], [side * .206, .018, -.048], side * .18);
        hairBox([.093, .177, .108], [side * .241, -.109, -.071], side * .15);
        hairBox([.073, .131, .089], [side * .23, -.22, -.081], side * -.15);
        add(true, accent, [.075, .029, .092], [side * .225, -.267, -.083]);
      }
      break;
    case "wolf":
      hairBox([.33, .105, .411], [-.035, .228, .006], -.081);
      hairBox([.276, .084, .079], [-.073, .138, -.204], .23);
      hairBox([.138, .073, .079], [.132, .153, -.201], -.27);
      hairBox([.388, .219, .13], [0, .05, .168]);
      for (const side of [-1, 1]) {
        hairBox([.107, .185, .27], [side * .197, .039, .086], side * .31);
        hairBox([.13, .15, .118], [side * .135, -.061, .214], side * .28);
      }
      break;
    case "side-braid":
      hairBox([.384, .208, .094], [0, .081, .184]);
      hairBox([.268, .093, .072], [.051, .143, -.209], -.21);
      hairBox([.077, .153, .303], [.195, .072, .041]);
      hairBox([.117, .225, .159], [-.209, -.003, .012], -.21);
      hairBox([.126, .144, .146], [-.235, -.132, -.021], -.25);
      hairBox([.096, .133, .121], [-.252, -.221, -.076], .18);
      add(true, accent, [.101, .031, .124], [-.244, -.26, -.084]);
      hairBox([.067, .061, .084], [-.235, -.294, -.091], .22);
      break;
    case "afro":
      hairBox([.473, .19, .461], [0, .167, .04]);
      hairBox([.384, .143, .398], [0, .267, .027], .047);
      hairBox([.209, .107, .267], [-.034, .342, .025], -.11);
      hairBox([.144, .163, .287], [-.203, .198, .027], .24);
      hairBox([.148, .15, .309], [.197, .196, .036], -.21);
      hairBox([.261, .171, .114], [0, .192, .208]);
      hairBox([.321, .103, .117], [.025, .218, -.197], -.09);
      break;
    case "giant-afro":
      hairBox([.497, .165, .454], [0, .220, .018]);
      hairBox([.636, .192, .562], [0, .342, .024]);
      hairBox([.729, .198, .590], [0, .431, .029]);
      hairBox([.631, .162, .522], [0, .548, .019]);
      hairBox([.506, .126, .421], [0, .636, .022]);
      hairBox([.301, .063, .294], [-.028, .689, .018]);
      for (const side of [-1, 1]) {
        hairBox([.146, .173, .380], [side * .321, .431, .021], side * .22);
        hairBox([.147, .112, .173], [side * .253, .508, -.215], side * .16);
      }
      hairBox([.440, .127, .138], [.018, .413, .287]);
      break;
    case "mohawk":
    case "giant-mohawk": {
      const tall = design.hairStyle === "giant-mohawk";
      hairBox([tall ? .164 : .128, .122, .432], [0, .265, .003]);
      const ridgeline = tall
        ? [[-.173, .578], [-.083, .731], [.007, .805], [.097, .698], [.187, .506]]
        : [[-.159, .377], [-.067, .442], [.025, .474], [.117, .410], [.190, .349]];
      for (const [z, top] of ridgeline) {
        const base = .319;
        hairBox([tall ? .151 : .111, top - base, .101], [0, (base + top) / 2, z]);
      }
      break;
    }
    case "undercut": {
      const stubble = ((hair & 0xfefefe) >>> 1) + 0x25211e;
      add(true, stubble, [.435, .116, .436], [0, .149, .013]);
      add(true, stubble, [.439, .081, .039], [0, .065, .201]);
      hairBox([.346, .115, .406], [.029, .222, .017], -.076);
      hairBox([.261, .104, .348], [.056, .291, .024], -.11);
      hairBox([.224, .087, .091], [.034, .192, -.19], -.27);
      break;
    }
  }

  if (design.face !== "classic") {
    const height = design.face === "bright" ? .079 : design.face === "gentle" ? .034 : .061;
    const smile = ["smile", "bright", "freckles"].includes(design.face);
    for (const sign of [-1, 1]) {
      eye(ink, [.049, height], sign * .091, .018);
      if (design.face === "bright") eye(0xfff4dd, [.019, .017], sign * .091 - .006, .036, -.229);
      if (design.face === "confident") eye(ink, [.068, .016], sign * .089, .079, -.222, sign * .23);
      if (design.face === "freckles") {
        eye(0xaa6c52, [.016, .014], sign * .125, -.045);
        eye(0xaa6c52, [.013, .013], sign * .157, -.056);
      }
      if (smile) eye(ink, [.022, .016], sign * .035, -.083, -.222, sign * .45);
    }
    eye(ink, [smile ? .064 : .047, .014], 0, -.094);
  }

  switch (design.outfit) {
    case "hoodie":
      cloth(mineral, [.25, .12], 0, .326);
      for (const sign of [-1, 1]) cloth(light, [.019, .149], sign * .075, .211);
      cloth(0x424d68, [.31, .12], 0, -.076);
      cloth(0x424d68, [.36, .169], 0, .271, .155);
      break;
    case "jacket":
      cloth(mineral, [.36, .097], 0, .332);
      cloth(light, [.023, .505], 0, .069);
      for (const sign of [-1, 1]) cloth(0x354741, [.135, .059], sign * .139, -.062);
      cloth(brass, [.086, .045], .148, .172);
      break;
    case "overalls":
      cloth(0x293f5b, [.4, .292], 0, .004);
      for (const sign of [-1, 1]) {
        cloth(0x293f5b, [.083, .298], sign * .146, .224);
        cloth(brass, [.041, .04], sign * .146, .135, -.165);
      }
      cloth(0x476482, [.153, .105], 0, .016, -.166);
      break;
    case "apron":
      cloth(0xe6cea7, [.367, .405], 0, .074);
      for (const sign of [-1, 1]) cloth(0xe6cea7, [.041, .232], sign * .12, .269);
      cloth(0xae7151, [.188, .091], .053, -.046, -.165);
      break;
    case "uniform":
      for (const sign of [-1, 1]) cloth(light, [.107, .105], sign * .055, .3, -.154, sign * .31);
      cloth(0x963d46, [.041, .246], 0, .239, -.166);
      for (let i = 0; i < 3; i++) cloth(brass, [.034, .033], 0, .064 - i * .085);
      cloth(brass, [.093, .041], .155, .207);
      break;
    case "sport":
      for (const sign of [-1, 1]) {
        cloth(light, [.041, .536], sign * .225, .085);
        cloth(light, [.041, .536], sign * .225, .085, .154);
      }
      cloth(mineral, [.247, .085], 0, .31);
      break;
    case "pilot":
      cloth(0xd3ddd9, [.53, .106], 0, .284);
      cloth(mineral, [.04, .42], 0, .038);
      cloth(brass, [.117, .063], .134, .162);
      cloth(mineral, [.44, .086], 0, -.147);
      break;
    case "varsity":
      sleeves(0xe5d8bc, 0x5e3d4d);
      add(false, 0x5e3d4d, [.557, .058, .319], [0, -.181, 0]);
      cloth(light, [.024, .435], 0, .105);
      cloth(light, [.11, .091], -.137, .186, -.161, -.17);
      cloth(0xbc5d58, [.065, .044], -.137, .187, -.172, -.17, true);
      break;
    case "cardigan":
      sleeves(0x506468, 0x83958e);
      cloth(0xf0e2c9, [.189, .438], 0, .106);
      for (const side of [-1, 1]) {
        cloth(0x435558, [.037, .293], side * .086, .213, -.165, side * .24);
        cloth(0x435558, [.133, .077], side * .163, -.079, -.158, 0, true);
      }
      cloth(0xa88b65, [.035, .035], 0, -.094, -.171, 0, true);
      break;
    case "street":
      sleeves(0x404756, 0x7c777c);
      for (const side of [-1, 1]) {
        cloth(0x2c3546, [.105, .399], side * .185, .133);
        cloth(0x657462, [.146, .126], side * .169, -.037, -.169);
      }
      cloth(0xe4aa63, [.126, .028], -.163, .236, -.166, 0, true);
      cloth(light, [.037, .042], .163, .095, -.165, 0, true);
      break;
    case "sailor":
      sleeves(0x516680, 0xe5d9c3);
      cloth(0x344f70, [.428, .172], 0, .264, .163);
      cloth(light, [.364, .025], 0, .193, .175, 0, true);
      for (const side of [-1, 1]) {
        cloth(light, [.091, .228], side * .09, .248, -.161, side * -.56);
      }
      cloth(0xb85162, [.088, .117], 0, .13, -.176);
      break;
    case "techwear":
      sleeves(0x262e3b, 0x647e78);
      add(false, 0x283444, [.553, .083, .321], [0, -.147, 0]);
      cloth(0x242e3b, [.072, .504], .027, .123, -.158, -.41);
      cloth(0x526f6b, [.147, .125], .137, .028, -.171);
      cloth(0x94d1b3, [.046, .03], .123, .053, -.183, 0, true);
      break;
    case "festival":
      sleeves(0x4c495f, 0xd0aa7f);
      add(false, 0x563e55, [.552, .076, .318], [0, -.147, 0]);
      cloth(0xe6b895, [.068, .303], -.083, .212, -.158, .55);
      cloth(0x913f57, [.075, .362], .071, .194, -.169, -.52);
      for (const side of [-1, 1]) {
        cloth(0xe6b895, [.061, .061], side * .165, .008, -.165, Math.PI / 4, true);
      }
      break;
  }

  switch (design.bottom) {
    case "pleated":
      add(false, 0x293349, [.517, .066, .351], [0, -.234, 0]);
      add(false, 0x41506b, [.525, .124, .372], [0, -.32, 0]);
      add(false, 0x41506b, [.556, .112, .422], [0, -.431, 0]);
      add(false, 0x41506b, [.588, .098, .47], [0, -.527, 0]);
      add(false, 0x53627a, [.592, .022, .474], [0, -.566, 0]);
      for (const side of [-1, 1]) {
        for (const x of [-.209, -.103, 0, .103, .209]) {
          cloth(0x344159, [.029, .086], x, -.52, side * .234, 0, true);
        }
      }
      break;
    case "aline":
      add(false, 0x654256, [.494, .063, .353], [0, -.234, 0]);
      add(false, 0x875b6b, [.521, .119, .375], [0, -.319, 0]);
      add(false, 0x875b6b, [.562, .117, .426], [0, -.433, 0]);
      add(false, 0x875b6b, [.625, .127, .48], [0, -.551, 0]);
      add(false, 0xbc8991, [.627, .025, .482], [0, -.596, 0]);
      cloth(brass, [.069, .043], .112, -.234, -.182, 0, true);
      break;
    case "plaid":
      skirtBand(0x583441, .516, .353, -.202, -.269);
      skirtBand(0xa35460, .566, .460, -.263, -.553);
      skirtBand(0x753f52, .582, .476, -.543, -.591);
      for (const zSide of [-1, 1]) {
        for (const x of [-.139, .139]) {
          add(false, 0x733b4e, [.077, .270, .010], [x, -.405, zSide * .231]);
          add(false, 0xc98379, [.012, .265, .009], [x + .035, -.405, zSide * .236], true);
        }
      }
      for (const xSide of [-1, 1]) {
        for (const z of [-.105, .105]) {
          add(false, 0x733b4e, [.010, .270, .054], [xSide * .284, -.405, z]);
        }
      }
      skirtBand(0xcaa475, .581, .475, -.348, -.364);
      skirtBand(0xcaa475, .581, .475, -.461, -.477);
      break;
    case "denim":
      skirtBand(0x28416a, .526, .356, -.203, -.267);
      skirtBand(0x426794, .550, .460, -.262, -.539);
      skirtBand(0x32527b, .563, .466, -.531, -.571);
      cloth(brass, [.041, .038], 0, -.234, -.184);
      for (const side of [-1, 1]) {
        cloth(0xb99869, [.013, .237], 0, -.402, side * .234, 0, true);
        cloth(0xc4a272, [.096, .015], side * .145, -.311, -.235, side * .31, true);
        cloth(0x315180, [.118, .091], side * .153, -.467, .236);
        cloth(0xbf9d69, [.111, .013], side * .153, -.437, .246, 0, true);
      }
      skirtBand(0xb69871, .568, .471, -.550, -.559);
      break;
    case "long-skirt":
      skirtBand(0x2d4d52, .520, .355, -.204, -.266);
      skirtBand(0x3c6768, .533, .370, -.262, -.446);
      skirtBand(0x3c6768, .568, .403, -.438, -.627);
      skirtBand(0x3c6768, .605, .448, -.618, -.852);
      skirtBand(0x30565b, .626, .463, -.842, -.888);
      skirtBand(0x63928b, .629, .466, -.854, -.866);
      for (const side of [-1, 1]) {
        cloth(0x4a7874, [.015, .178], side * .125, -.730, -.225, side * .10, true);
        cloth(0x4a7874, [.015, .178], side * .125, -.730, .225, side * .10, true);
      }
      break;
    case "tulle":
      skirtBand(0x6a5b82, .519, .359, -.203, -.268);
      skirtBand(0xae9ebc, .540, .385, -.261, -.350);
      skirtBand(0x9584aa, .583, .424, -.340, -.445);
      skirtBand(0xb0a1c4, .646, .474, -.433, -.557);
      skirtBand(0xd1bfd7, .671, .497, -.549, -.585);
      skirtBand(0xc9b4d2, .597, .438, -.413, -.434);
      for (const zSide of [-1, 1]) {
        for (const x of [-.173, .062, .190]) {
          cloth(0xe0d1df, [.024, .024], x, -.490, zSide * .238, Math.PI / 4, true);
        }
      }
      break;
    case "sport-skirt":
      skirtBand(0x283d58, .524, .358, -.202, -.263);
      skirtBand(0x245f81, .557, .392, -.259, -.402);
      skirtBand(0x297199, .596, .468, -.394, -.490);
      skirtBand(0xf1eac5, .601, .474, -.440, -.465);
      skirtBand(0xaccd79, .600, .472, -.472, -.483);
      for (const side of [-1, 1]) {
        cloth(0xaccd79, [.070, .032], side * .161, -.329, side * .198, side * .19);
        add(false, 0xe8e0bc, [.014, .088, .025], [side * .286, -.346, 0], true);
      }
      break;
    case "cargo":
      for (const target of ["left-leg", "right-leg"]) {
        const side = target === "left-leg" ? -1 : 1;
        limb(target, 0x59624c, [.235, .252, .718], [side * .535, .109, .01]);
        limb(target, 0x6c755c, [.255, .068, .745], [side * .547, .23, .01], true);
        limb(target, 0x353e35, [1.033, .089, 1.027], [0, -.424, 0], true);
      }
      break;
  }

  const lift = { afro: .105, "giant-afro": .495, mohawk: .265, "giant-mohawk": .60 };
  const hatLift = ["cap", "beanie", "helmet"].includes(design.accessory) ? lift[design.hairStyle] ?? 0 : 0;
  const gear = (color, size, [x, y, z]) => add(true, color, size, [x, y + hatLift, z]);
  switch (design.accessory) {
    case "glasses":
      for (const sign of [-1, 1]) {
        for (const y of [-.031, .071]) eye(mineral, [.134, .018], sign * .103, y, -.24);
        for (const x of [.044, .162]) eye(mineral, [.019, .102], sign * x, .02, -.24);
      }
      eye(mineral, [.077, .017], 0, .027, -.24);
      break;
    case "cap":
      gear(mineral, [.468, .133, .467], [0, .237, .019]);
      gear(mineral, [.41, .044, .17], [0, .165, -.262]);
      gear(brass, [.083, .039, .014], [0, .221, -.22]);
      break;
    case "beanie":
      gear(accent, [.473, .136, .47], [0, .215, 0]);
      gear(accent, [.347, .057, .374], [0, .298, .029]);
      gear(mineral, [.474, .043, .472], [0, .156, 0]);
      break;
    case "helmet":
      gear(0xe59536, [.49, .116, .466], [0, .241, .013]);
      gear(brass, [.508, .039, .551], [0, .182, -.027]);
      gear(0xf1aa45, [.088, .055, .424], [0, .316, .011]);
      break;
    case "headphones":
      gear(mineral, [.502, .028, .118], [0, .311, .033]);
      for (const sign of [-1, 1]) {
        gear(mineral, [.029, .194, .113], [sign * .236, .222, .039]);
        gear(mineral, [.087, .177, .158], [sign * .241, .062, .02]);
        gear(light, [.018, .113, .106], [sign * .286, .062, .02]);
      }
      break;
  }
  return details;
}
