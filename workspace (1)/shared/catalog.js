// APEX VELOCITY — Shared game catalog
// Pure data + tiny pure helpers. Imported by both the Node/SQLite backend and the browser client.

export const GAME = {
  title: 'APEX VELOCITY',
  tagline: 'DOMINATE THE LINE',
  version: '1.0.0',
  startingCredits: 25000,
  starterVehicle: 'falcon_gt',
  maxUpgradeLevel: 5,
  aiOpponents: 7,
};

export const FINISHES = [
  { id: 'gloss', name: 'Gloss', roughness: 0.16, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.03, env: 1.25 },
  { id: 'metallic', name: 'Metallic', roughness: 0.3, metalness: 0.82, clearcoat: 0.85, clearcoatRoughness: 0.06, env: 1.35 },
  { id: 'matte', name: 'Matte', roughness: 0.72, metalness: 0.25, clearcoat: 0.0, clearcoatRoughness: 0.5, env: 0.9 },
  { id: 'chrome', name: 'Chrome', roughness: 0.05, metalness: 1.0, clearcoat: 0.6, clearcoatRoughness: 0.02, env: 1.7 },
  { id: 'carbon', name: 'Carbon', roughness: 0.36, metalness: 0.55, clearcoat: 0.9, clearcoatRoughness: 0.08, env: 1.3, carbon: true },
];

export const PAINT_COLORS = [
  '#e63946', '#ff4d00', '#ffb703', '#ffe600', '#7bd389', '#00c2a8',
  '#00b4d8', '#0077ff', '#3a0ca3', '#7b2cbf', '#c9184a', '#ff70a6',
  '#f8f9fa', '#c0c7d0', '#5c6672', '#14161b',
];

export const RIM_COLORS = ['#c0c7d0', '#8d99ae', '#2b2d42', '#111318', '#d4af37', '#ff7a18', '#00e5ff', '#e63946'];
export const CALIPER_COLORS = ['#ff3b30', '#ffb703', '#00e5ff', '#ffe600', '#111318', '#7b2cbf'];

export const UPGRADE_COMPONENTS = [
  { id: 'engine', name: 'Engine', icon: 'engine', baseCost: 1500, effect: 'Power', desc: '+6.5% engine power per level' },
  { id: 'turbo', name: 'Turbo & Nitro', icon: 'turbo', baseCost: 1800, effect: 'Boost', desc: '+4.5% power & stronger nitro per level' },
  { id: 'gearbox', name: 'Gearbox', icon: 'gearbox', baseCost: 1300, effect: 'Shift', desc: 'Faster gear shifts & launch per level' },
  { id: 'tires', name: 'Tyres', icon: 'tire', baseCost: 1200, effect: 'Grip', desc: '+4% dry grip and +3% wet grip per level' },
  { id: 'brakes', name: 'Brakes', icon: 'brake', baseCost: 1150, effect: 'Braking', desc: '+6% braking force per level' },
  { id: 'chassis', name: 'Chassis & Aero', icon: 'chassis', baseCost: 1600, effect: 'Aero', desc: '-2.5% weight & +5% downforce per level' },
];

export const DIFFICULTIES = {
  rookie: { id: 'rookie', name: 'Rookie', ai: 0.83, rewardMult: 0.8, color: '#7bd389', desc: 'Relaxed rivals. Learn every apex.' },
  pro: { id: 'pro', name: 'Pro', ai: 0.915, rewardMult: 1.0, color: '#00b4d8', desc: 'Sharp, competitive racers.' },
  elite: { id: 'elite', name: 'Elite', ai: 0.96, rewardMult: 1.3, color: '#ffb703', desc: 'Aggressive overtakes and late braking.' },
  legend: { id: 'legend', name: 'Legend', ai: 1.0, rewardMult: 1.65, color: '#ff3b5c', desc: 'No mercy. Maximum reward.' },
};

export const WEATHER = {
  clear: { id: 'clear', name: 'Clear', wet: 0, grip: 1.0, rewardMult: 1.0, icon: 'sun', desc: 'Dry tarmac, full grip' },
  overcast: { id: 'overcast', name: 'Overcast', wet: 0, grip: 0.99, rewardMult: 1.0, icon: 'cloud', desc: 'Cool air, dry tarmac' },
  rain: { id: 'rain', name: 'Rain', wet: 1, grip: 0.8, rewardMult: 1.12, icon: 'rain', desc: 'Wet tarmac — longer braking zones' },
  storm: { id: 'storm', name: 'Storm', wet: 1, grip: 0.73, rewardMult: 1.2, icon: 'storm', desc: 'Heavy rain, lightning, low grip' },
  snow: { id: 'snow', name: 'Snow', wet: 1, grip: 0.64, rewardMult: 1.15, icon: 'snow', desc: 'Snowy pass — slippery and treacherous' },
};

// ---------------------------------------------------------------------------
// VEHICLES
// Every car has its own dimensions, engine, chassis, gearing, sound profile and
// body blueprint consumed by the procedural 3D car builder.
// ---------------------------------------------------------------------------
export const VEHICLES = [
  {
    id: 'falcon_gt', name: 'Falcon GT', brand: 'Falcon Motors', category: 'Sports', price: 0, unlockLevel: 1,
    tagline: 'The perfectly balanced all-rounder. Sharp, playful and endlessly tuneable.',
    paint: '#e63946', accent: '#f8f9fa',
    specs: {
      power: 350, torque: 500, mass: 1480, topSpeed: 285, accel100: 4.2, gears: 6, drive: 'RWD',
      grip: 1.16, brakeG: 1.28, downforce: 0.45, steer: 0.58, shiftTime: 0.2, nitroPower: 1.38,
      launch: 1.02, aeroDrag: 1.0,
      dims: { length: 4.58, width: 1.9, height: 1.28, wheelbase: 2.66, track: 1.62, wheelR: 0.345, wheelW: 0.27 },
      body: { template: 'sports', wing: 'ducktail', roof: 'coupe', cabinPeak: 0.56, cabinHeight: 0.52, cabinInset: 0.16, stance: 0.2 },
      sound: { name: '5.0L V8', cylinders: 8, idle: 820, redline: 7400, tone: 440, rasp: 0.62, whine: 0.06, electric: 0.0 },
    },
    palettes: ['#e63946', '#ffb703', '#0077ff', '#f8f9fa', '#14161b', '#00c2a8'],
  },
  {
    id: 'kestrel_r', name: 'Kestrel R', brand: 'Kestrel Works', category: 'Sports', price: 38000, unlockLevel: 2,
    tagline: 'Twin-turbo straight-six precision. A scalpel for the circuit.',
    paint: '#ffb703', accent: '#14161b',
    specs: {
      power: 415, torque: 560, mass: 1395, topSpeed: 312, accel100: 3.8, gears: 6, drive: 'RWD',
      grip: 1.22, brakeG: 1.36, downforce: 0.56, steer: 0.58, shiftTime: 0.18, nitroPower: 1.4,
      launch: 1.05, aeroDrag: 0.98,
      dims: { length: 4.48, width: 1.94, height: 1.24, wheelbase: 2.62, track: 1.65, wheelR: 0.35, wheelW: 0.29 },
      body: { template: 'sports', wing: 'lip', roof: 'coupe', cabinPeak: 0.55, cabinHeight: 0.5, cabinInset: 0.18, stance: 0.14, hoodVents: 2 },
      sound: { name: '3.0L I6 Twin-Turbo', cylinders: 6, idle: 860, redline: 7800, tone: 540, rasp: 0.48, whine: 0.38, electric: 0.0 },
    },
    palettes: ['#ffb703', '#e63946', '#00b4d8', '#f8f9fa', '#2b2d42', '#7bd389'],
  },
  {
    id: 'tempest_400', name: 'Tempest 400', brand: 'Tempest Auto', category: 'Performance Sedan', price: 42000, unlockLevel: 2,
    tagline: 'Four doors, all-wheel drive and a twin-turbo V6 that never stops pulling.',
    paint: '#3a86ff', accent: '#f8f9fa',
    specs: {
      power: 390, torque: 600, mass: 1790, topSpeed: 296, accel100: 4.2, gears: 8, drive: 'AWD',
      grip: 1.19, brakeG: 1.3, downforce: 0.4, steer: 0.56, shiftTime: 0.16, nitroPower: 1.38,
      launch: 0.9, aeroDrag: 1.06,
      dims: { length: 4.92, width: 1.92, height: 1.42, wheelbase: 2.95, track: 1.64, wheelR: 0.35, wheelW: 0.28 },
      body: { template: 'sedan', wing: 'ducktail', roof: 'sedan', cabinPeak: 0.58, cabinHeight: 0.58, cabinInset: 0.15, stance: 0.18, doors: 4 },
      sound: { name: '3.0L V6 Twin-Turbo', cylinders: 6, idle: 780, redline: 7000, tone: 390, rasp: 0.4, whine: 0.34, electric: 0.0 },
    },
    palettes: ['#3a86ff', '#14161b', '#c0c7d0', '#e63946', '#00c2a8', '#f8f9fa'],
  },
  {
    id: 'sovereign_s', name: 'Sovereign S', brand: 'Sovereign', category: 'Performance Sedan', price: 86000, unlockLevel: 4,
    tagline: 'A supercharged V8 luxury missile wrapped in a tailored four-door silhouette.',
    paint: '#2b2d42', accent: '#d4af37',
    specs: {
      power: 490, torque: 720, mass: 1880, topSpeed: 326, accel100: 3.5, gears: 8, drive: 'AWD',
      grip: 1.25, brakeG: 1.4, downforce: 0.5, steer: 0.55, shiftTime: 0.14, nitroPower: 1.4,
      launch: 0.96, aeroDrag: 1.05,
      dims: { length: 5.06, width: 1.98, height: 1.43, wheelbase: 3.02, track: 1.68, wheelR: 0.36, wheelW: 0.3 },
      body: { template: 'sedan', wing: 'lip', roof: 'sedan', cabinPeak: 0.57, cabinHeight: 0.6, cabinInset: 0.15, stance: 0.1, doors: 4, chromeTrim: true },
      sound: { name: '5.0L V8 Supercharged', cylinders: 8, idle: 720, redline: 6800, tone: 320, rasp: 0.5, whine: 0.3, electric: 0.0 },
    },
    palettes: ['#2b2d42', '#f8f9fa', '#5c6672', '#d4af37', '#7b2cbf', '#14161b'],
  },
  {
    id: 'aurelia_gt', name: 'Aurelia GT', brand: 'Aurelia', category: 'Supercar', price: 140000, unlockLevel: 5,
    tagline: 'Naturally aspirated V10 artistry. Every corner is a symphony.',
    paint: '#ff006e', accent: '#f8f9fa',
    specs: {
      power: 540, torque: 560, mass: 1520, topSpeed: 336, accel100: 3.2, gears: 7, drive: 'RWD',
      grip: 1.28, brakeG: 1.45, downforce: 0.7, steer: 0.56, shiftTime: 0.15, nitroPower: 1.42,
      launch: 1.09, aeroDrag: 0.96,
      dims: { length: 4.64, width: 2.0, height: 1.18, wheelbase: 2.68, track: 1.7, wheelR: 0.355, wheelW: 0.31 },
      body: { template: 'super', wing: 'active', roof: 'coupe', cabinPeak: 0.52, cabinHeight: 0.5, cabinInset: 0.2, stance: 0.08, sideIntakes: true },
      sound: { name: '5.2L V10', cylinders: 10, idle: 850, redline: 8400, tone: 320, rasp: 0.78, whine: 0.05, electric: 0.0 },
    },
    palettes: ['#ff006e', '#ffb703', '#00b4d8', '#f8f9fa', '#e63946', '#14161b'],
  },
  {
    id: 'solis_sv', name: 'Solis SV', brand: 'Solis Automobili', category: 'Supercar', price: 235000, unlockLevel: 6,
    tagline: 'Twin-turbo V8, active aero and razor-sharp all-wheel-drive traction.',
    paint: '#ff6b00', accent: '#14161b',
    specs: {
      power: 620, torque: 720, mass: 1455, topSpeed: 349, accel100: 2.9, gears: 7, drive: 'AWD',
      grip: 1.31, brakeG: 1.5, downforce: 0.78, steer: 0.56, shiftTime: 0.13, nitroPower: 1.44,
      launch: 1.02, aeroDrag: 0.95,
      dims: { length: 4.58, width: 2.02, height: 1.16, wheelbase: 2.7, track: 1.72, wheelR: 0.36, wheelW: 0.32 },
      body: { template: 'super', wing: 'active', roof: 'coupe', cabinPeak: 0.53, cabinHeight: 0.48, cabinInset: 0.22, stance: 0.06, sideIntakes: true, hoodVents: 2 },
      sound: { name: '4.0L V8 Twin-Turbo', cylinders: 8, idle: 780, redline: 7900, tone: 470, rasp: 0.7, whine: 0.38, electric: 0.0 },
    },
    palettes: ['#ff6b00', '#e63946', '#00c2a8', '#f8f9fa', '#3a0ca3', '#14161b'],
  },
  {
    id: 'asterion_r', name: 'Asterion R', brand: 'Asterion', category: 'Supercar', price: 310000, unlockLevel: 7,
    tagline: 'A rear-drive V10 track weapon with a carbon spine and a wing that means business.',
    paint: '#00c2a8', accent: '#14161b',
    specs: {
      power: 695, torque: 640, mass: 1380, topSpeed: 358, accel100: 2.8, gears: 7, drive: 'RWD',
      grip: 1.34, brakeG: 1.55, downforce: 0.82, steer: 0.55, shiftTime: 0.12, nitroPower: 1.45,
      launch: 1.13, aeroDrag: 0.94,
      dims: { length: 4.68, width: 2.04, height: 1.15, wheelbase: 2.72, track: 1.74, wheelR: 0.36, wheelW: 0.33 },
      body: { template: 'super', wing: 'gt', roof: 'coupe', cabinPeak: 0.52, cabinHeight: 0.47, cabinInset: 0.23, stance: 0.05, sideIntakes: true, hoodVents: 4, carbon: true },
      sound: { name: '5.6L V10', cylinders: 10, idle: 900, redline: 8600, tone: 280, rasp: 0.82, whine: 0.08, electric: 0.1 },
    },
    palettes: ['#00c2a8', '#ffb703', '#7b2cbf', '#f8f9fa', '#e63946', '#111318'],
  },
  {
    id: 'vortex_v12', name: 'Vortex V12', brand: 'Vortex', category: 'Hypercar', price: 460000, unlockLevel: 8,
    tagline: 'A quad-turbo V12 masterpiece. 770 kW of pure, unfiltered theatre.',
    paint: '#e11d2e', accent: '#14161b',
    specs: {
      power: 770, torque: 900, mass: 1490, topSpeed: 373, accel100: 2.6, gears: 8, drive: 'AWD',
      grip: 1.36, brakeG: 1.58, downforce: 0.95, steer: 0.55, shiftTime: 0.11, nitroPower: 1.47,
      launch: 1.07, aeroDrag: 0.92,
      dims: { length: 4.74, width: 2.06, height: 1.12, wheelbase: 2.75, track: 1.76, wheelR: 0.365, wheelW: 0.34 },
      body: { template: 'hyper', wing: 'swan', roof: 'coupe', cabinPeak: 0.5, cabinHeight: 0.46, cabinInset: 0.25, stance: 0.04, sideIntakes: true, roofScoop: true, carbon: true },
      sound: { name: '6.5L V12 Quad-Turbo', cylinders: 12, idle: 950, redline: 8800, tone: 180, rasp: 0.86, whine: 0.1, electric: 0.08 },
    },
    palettes: ['#e11d2e', '#ff6b00', '#00b4d8', '#f8f9fa', '#111318', '#7b2cbf'],
  },
  {
    id: 'raijin_type_r', name: 'Raijin Type-R', brand: 'Raijin', category: 'Hypercar', price: 600000, unlockLevel: 9,
    tagline: 'Electrified V6 hybrid fury with a thunderous top-end and instantaneous torque fill.',
    paint: '#f8f9fa', accent: '#e63946',
    specs: {
      power: 830, torque: 980, mass: 1540, topSpeed: 381, accel100: 2.4, gears: 7, drive: 'AWD',
      grip: 1.38, brakeG: 1.6, downforce: 1.0, steer: 0.55, shiftTime: 0.09, nitroPower: 1.48,
      launch: 1.1, aeroDrag: 0.91,
      dims: { length: 4.7, width: 2.05, height: 1.14, wheelbase: 2.74, track: 1.75, wheelR: 0.365, wheelW: 0.34 },
      body: { template: 'hyper', wing: 'gt', roof: 'coupe', cabinPeak: 0.52, cabinHeight: 0.48, cabinInset: 0.24, stance: 0.05, sideIntakes: true, roofScoop: true, carbon: true, accentStripes: true },
      sound: { name: '3.5L V6 Hybrid', cylinders: 6, idle: 1000, redline: 9500, tone: 380, rasp: 0.66, whine: 0.48, electric: 0.4 },
    },
    palettes: ['#f8f9fa', '#e63946', '#14161b', '#00e5ff', '#ffb703', '#c0c7d0'],
  },
  {
    id: 'nighthawk_x', name: 'Nighthawk X', brand: 'Nighthawk', category: 'Hypercar', price: 760000, unlockLevel: 10,
    tagline: 'Stealth-fighter aerodynamics, hybrid V8 power and a top speed closing on 400 km/h.',
    paint: '#15171c', accent: '#00e5ff',
    specs: {
      power: 910, torque: 1050, mass: 1430, topSpeed: 396, accel100: 2.3, gears: 8, drive: 'AWD',
      grip: 1.4, brakeG: 1.64, downforce: 1.05, steer: 0.55, shiftTime: 0.085, nitroPower: 1.5,
      launch: 1.09, aeroDrag: 0.9,
      dims: { length: 4.8, width: 2.08, height: 1.1, wheelbase: 2.78, track: 1.78, wheelR: 0.37, wheelW: 0.35 },
      body: { template: 'hyper', wing: 'swan', roof: 'coupe', cabinPeak: 0.5, cabinHeight: 0.45, cabinInset: 0.26, stance: 0.03, sideIntakes: true, roofScoop: true, carbon: true, accentStripes: true },
      sound: { name: '4.4L V8 Hybrid', cylinders: 8, idle: 860, redline: 8600, tone: 420, rasp: 0.82, whine: 0.34, electric: 0.3 },
    },
    palettes: ['#15171c', '#3a0ca3', '#e63946', '#c0c7d0', '#00e5ff', '#f8f9fa'],
  },
  {
    id: 'nebula_one', name: 'Nebula One', brand: 'Nebula Racing', category: 'Prototype', price: 920000, unlockLevel: 11,
    tagline: 'A Le Mans-derived closed-cockpit prototype. 980 kg of downforce-obsessed engineering.',
    paint: '#00f5d4', accent: '#14161b',
    specs: {
      power: 800, torque: 880, mass: 980, topSpeed: 386, accel100: 2.2, gears: 7, drive: 'AWD',
      grip: 1.46, brakeG: 1.75, downforce: 1.35, steer: 0.54, shiftTime: 0.08, nitroPower: 1.5,
      launch: 1.1, aeroDrag: 0.88,
      dims: { length: 4.96, width: 2.02, height: 1.06, wheelbase: 2.92, track: 1.7, wheelR: 0.365, wheelW: 0.35 },
      body: { template: 'prototype', wing: 'endurance', roof: 'bubble', cabinPeak: 0.5, cabinHeight: 0.46, cabinInset: 0.24, stance: 0.02, roofFin: true, sideIntakes: true, carbon: true },
      sound: { name: '3.0L V6 Turbo Hybrid Proto', cylinders: 6, idle: 1100, redline: 9000, tone: 560, rasp: 0.68, whine: 0.55, electric: 0.5 },
    },
    palettes: ['#00f5d4', '#14161b', '#e63946', '#ffb703', '#f8f9fa', '#0077ff'],
  },
  {
    id: 'valkyrie_zero', name: 'Valkyrie Zero', brand: 'Valkyrie Hypercars', category: 'Hypercar', price: 1250000, unlockLevel: 12,
    tagline: 'The apex predator. 1,120 kW, active aero and a 420 km/h ceiling. Nothing is faster.',
    paint: '#ffd60a', accent: '#111318',
    specs: {
      power: 1120, torque: 1280, mass: 1380, topSpeed: 420, accel100: 2.0, gears: 8, drive: 'AWD',
      grip: 1.44, brakeG: 1.7, downforce: 1.15, steer: 0.55, shiftTime: 0.075, nitroPower: 1.52,
      launch: 1.1, aeroDrag: 0.88,
      dims: { length: 4.84, width: 2.1, height: 1.08, wheelbase: 2.8, track: 1.8, wheelR: 0.37, wheelW: 0.36 },
      body: { template: 'hyper', wing: 'swan', roof: 'coupe', cabinPeak: 0.5, cabinHeight: 0.44, cabinInset: 0.27, stance: 0.02, sideIntakes: true, roofScoop: true, carbon: true, accentStripes: true, goldAccents: true },
      sound: { name: '6.0L V12 Hybrid', cylinders: 12, idle: 1050, redline: 9400, tone: 150, rasp: 0.9, whine: 0.2, electric: 0.32 },
    },
    palettes: ['#ffd60a', '#e63946', '#f8f9fa', '#111318', '#00e5ff', '#7b2cbf'],
  },
];

export const VEHICLE_BY_ID = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));

// ---------------------------------------------------------------------------
// TRACKS
// Points are [x, y, z] control points of a closed centripetal Catmull-Rom loop.
// `tunnels` are fractional ranges [start,end) of the lap.
// ---------------------------------------------------------------------------
export const TRACKS = [
  {
    id: 'meridian', name: 'Meridian City Circuit', location: 'Meridian, USA', env: 'city', time: 'day',
    subtitle: 'Modern city circuit · Fast sweepers & a downtown tunnel',
    laps: 3, width: 15, difficulty: 1, unlock: { type: 'free' },
    weather: ['clear', 'overcast', 'rain'], tunnels: [{ start: 0.455, end: 0.52 }],
    color: '#00b4d8', color2: '#3a0ca3',
    points: [
      [0, 0, 0], [0, 0, 150], [31, 0, 265], [130, 1, 330], [255, 2, 315], [330, 3, 220], [315, 3, 110],
      [380, 4, 20], [430, 4, -100], [365, 4, -215], [225, 3, -205], [125, 1, -130], [55, 0, -115], [8, 0, -72],
    ],
  },
  {
    id: 'coast', name: 'Azure Coast Highway', location: 'Costa Azure', env: 'coast', time: 'sunset',
    subtitle: 'Coastal highway · Sun-kissed sweepers above the ocean',
    laps: 3, width: 18, difficulty: 1, unlock: { type: 'free' },
    weather: ['clear', 'overcast', 'rain'], tunnels: [],
    color: '#ff7a18', color2: '#ff2d7a',
    points: [
      [0, 2, 0], [0, 2, 210], [30, 3, 380], [150, 6, 490], [330, 10, 520], [500, 8, 440], [590, 5, 290],
      [550, 3, 140], [620, 2, 0], [590, 1, -160], [450, 2, -260], [280, 3, -250], [150, 1, -180], [50, 0, -120], [0, 1, -50],
    ],
  },
  {
    id: 'velocita', name: 'Velocita Grand Prix Circuit', location: 'Monza Valley, IT', env: 'circuit', time: 'day',
    subtitle: 'Pro racing circuit · Grandstands, curbs and a fearsome back straight',
    laps: 3, width: 15, difficulty: 2, unlock: { type: 'free' },
    weather: ['clear', 'overcast', 'rain'], tunnels: [],
    color: '#7bd389', color2: '#00b4d8',
    points: [
      [0, 0, 0], [0, 0, 260], [35, 0, 370], [155, 1, 415], [260, 1, 350], [245, 1, 250], [340, 1, 205],
      [470, 2, 265], [575, 2, 210], [580, 2, 75], [480, 1, 0], [500, 0, -130], [420, 1, -235], [250, 2, -245],
      [150, 1, -150], [70, 0, -130], [0, 0, -55],
    ],
  },
  {
    id: 'alpine', name: 'Alpine Pass', location: 'St. Moritz Alps', env: 'alpine', time: 'overcast',
    subtitle: 'Mountain pass · Elevation, snow-capped peaks and a rock tunnel',
    laps: 3, width: 13, difficulty: 3, unlock: { type: 'career', championshipId: 'rookie', price: 45000 },
    weather: ['overcast', 'snow', 'clear', 'rain'], tunnels: [{ start: 0.575, end: 0.645 }],
    color: '#c0c7d0', color2: '#3a86ff',
    points: [
      [0, 10, 0], [0, 12, 140], [55, 16, 255], [170, 22, 315], [290, 28, 300], [380, 34, 230], [420, 38, 120],
      [470, 36, 20], [430, 30, -90], [300, 24, -120], [170, 18, -110], [70, 13, -130], [10, 10, -115], [0, 10, -65],
    ],
  },
  {
    id: 'mesa', name: 'Red Mesa Highway', location: 'Sonora Desert, MX', env: 'desert', time: 'sunset',
    subtitle: 'Desert highway · Huge sightlines, high speed and desert heat',
    laps: 3, width: 18, difficulty: 2, unlock: { type: 'career', championshipId: 'coastal', price: 60000 },
    weather: ['clear', 'overcast', 'storm'], tunnels: [],
    color: '#ff6b35', color2: '#ffb703',
    points: [
      [0, 0, 0], [0, -1, 170], [45, -2, 330], [170, -2, 430], [340, -1, 450], [480, 0, 380], [560, 1, 240],
      [540, 2, 90], [630, 2, -40], [610, 2, -200], [490, 2, -300], [330, 2, -310], [190, 1, -240], [90, 0, -150], [20, 0, -70],
    ],
  },
  {
    id: 'neo_tokyo', name: 'Neo Tokyo Midnight', location: 'Neo Tokyo, JP', env: 'tokyo', time: 'night',
    subtitle: 'Night-time urban · Neon canyons, rain-slick streets and a tunnel',
    laps: 3, width: 14, difficulty: 3, unlock: { type: 'career', championshipId: 'alpine', price: 90000 },
    weather: ['rain', 'storm', 'overcast'], tunnels: [{ start: 0.225, end: 0.305 }],
    color: '#ff2d7a', color2: '#00e5ff',
    points: [
      [-150, 0, 0], [-150, 0, 170], [-110, 0, 280], [0, 0, 340], [140, 0, 360], [270, 0, 310], [380, 0, 330],
      [480, 0, 300], [550, 0, 210], [570, 0, 90], [520, 0, -20], [400, 0, -70], [250, 0, -60], [100, 0, -40],
      [-40, 0, -70], [-130, 0, -55],
    ],
  },
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

// ---------------------------------------------------------------------------
// CAREER
// ---------------------------------------------------------------------------
export const CHAMPIONSHIPS = [
  {
    id: 'rookie', order: 1, name: 'Rookie Ascension', subtitle: 'From street lights to podium fights',
    desc: 'Cut your teeth on the Meridian street circuit and the Velocita Grand Prix layout. Win the rookie crown to unlock the Alpine Pass.',
    required: null, unlockTrack: 'alpine', rewardCredits: 15000, color: '#00e5ff', color2: '#3a86ff',
  },
  {
    id: 'coastal', order: 2, name: 'Coastal Charge', subtitle: 'Sunset sweepers at 300 km/h',
    desc: 'Trade city walls for ocean air on the Azure Coast Highway. Conquer the coast to unlock the Red Mesa Highway.',
    required: 'rookie', unlockTrack: 'mesa', rewardCredits: 25000, color: '#ff7a18', color2: '#ff2d7a',
  },
  {
    id: 'alpine', order: 3, name: 'Alpine Masters', subtitle: 'Thin air, tight lines, zero mistakes',
    desc: 'Snow, elevation and narrow mountain walls. Master the pass to unlock the neon-drenched streets of Neo Tokyo.',
    required: 'coastal', unlockTrack: 'neo_tokyo', rewardCredits: 40000, color: '#8ecae6', color2: '#3a86ff',
  },
  {
    id: 'desert', order: 4, name: 'Desert Storm', subtitle: 'Flat-out across the Red Mesa',
    desc: 'High speed, huge drift angles and blistering heat. Claim the desert crown and prove you are elite.',
    required: 'alpine', unlockTrack: null, rewardCredits: 60000, color: '#ff6b35', color2: '#ffb703',
  },
  {
    id: 'tokyo', order: 5, name: 'Neo Tokyo Legends', subtitle: 'The final trial under neon rain',
    desc: 'The best racers in the world meet beneath the neon. Survive the midnight streets to become an Apex Legend.',
    required: 'desert', unlockTrack: null, rewardCredits: 100000, color: '#ff2d7a', color2: '#00e5ff',
  },
];

export const CAREER_EVENTS = [
  // Rookie Ascension
  { id: 'r1', championshipId: 'rookie', order: 1, name: 'First Light', trackId: 'meridian', mode: 'race', laps: 3, difficulty: 'rookie', weather: 'clear', opponents: 7, minPR: 250, rewardCredits: 6000, rewardXp: 500, firstClearBonus: 3000, desc: 'Your first professional grid. Keep it clean and learn the racing line.' },
  { id: 'r2', championshipId: 'rookie', order: 2, name: 'Grand Prix Debut', trackId: 'velocita', mode: 'race', laps: 3, difficulty: 'rookie', weather: 'overcast', opponents: 7, minPR: 265, rewardCredits: 7000, rewardXp: 600, firstClearBonus: 3500, desc: 'A real racing circuit with curbs, grandstands and a long back straight.' },
  { id: 'r3', championshipId: 'rookie', order: 3, name: 'Checkpoint Rush', trackId: 'meridian', mode: 'checkpoint', laps: 2, difficulty: 'rookie', weather: 'rain', opponents: 7, minPR: 270, rewardCredits: 8000, rewardXp: 650, firstClearBonus: 4000, desc: 'Beat the clock. Every checkpoint adds precious seconds in the rain.' },
  { id: 'r4', championshipId: 'rookie', order: 4, name: 'Rookie Finale', trackId: 'velocita', mode: 'race', laps: 4, difficulty: 'pro', weather: 'clear', opponents: 7, minPR: 280, rewardCredits: 10000, rewardXp: 900, firstClearBonus: 6000, desc: 'Win the crown and unlock the Alpine Pass.' },

  // Coastal Charge
  { id: 'c1', championshipId: 'coastal', order: 1, name: 'Ocean Drive', trackId: 'coast', mode: 'race', laps: 3, difficulty: 'pro', weather: 'clear', opponents: 7, minPR: 290, rewardCredits: 12000, rewardXp: 900, firstClearBonus: 5000, desc: 'Fast, flowing sweepers above the sea. Carry momentum and stay off the walls.' },
  { id: 'c2', championshipId: 'coastal', order: 2, name: 'Knockout by the Bay', trackId: 'coast', mode: 'knockout', laps: 8, difficulty: 'pro', weather: 'clear', opponents: 7, minPR: 300, rewardCredits: 13000, rewardXp: 950, firstClearBonus: 5000, desc: 'Last place is eliminated at the end of every lap. Do not be last.' },
  { id: 'c3', championshipId: 'coastal', order: 3, name: 'Velocita Trial', trackId: 'velocita', mode: 'time_trial', laps: 3, difficulty: 'pro', weather: 'overcast', opponents: 0, minPR: 300, rewardCredits: 9000, rewardXp: 700, firstClearBonus: 4000, desc: 'Just you and the clock. Set the fastest lap you can on the Grand Prix circuit.' },
  { id: 'c4', championshipId: 'coastal', order: 4, name: 'Coastal Crown', trackId: 'coast', mode: 'race', laps: 4, difficulty: 'pro', weather: 'clear', opponents: 7, minPR: 310, rewardCredits: 16000, rewardXp: 1300, firstClearBonus: 7000, desc: 'Claim the coast and unlock the Red Mesa Highway.' },

  // Alpine Masters
  { id: 'a1', championshipId: 'alpine', order: 1, name: 'Cold Start', trackId: 'alpine', mode: 'race', laps: 3, difficulty: 'elite', weather: 'overcast', opponents: 7, minPR: 320, rewardCredits: 17000, rewardXp: 1300, firstClearBonus: 6000, desc: 'Narrow mountain tarmac with real elevation. Brake earlier than you think.' },
  { id: 'a2', championshipId: 'alpine', order: 2, name: 'Checkpoint Ascent', trackId: 'alpine', mode: 'checkpoint', laps: 2, difficulty: 'elite', weather: 'snow', opponents: 7, minPR: 328, rewardCredits: 18000, rewardXp: 1400, firstClearBonus: 6000, desc: 'Snow, low grip and the ticking clock. Smooth is fast.' },
  { id: 'a3', championshipId: 'alpine', order: 3, name: 'Elimination Ridge', trackId: 'alpine', mode: 'elimination', laps: 4, difficulty: 'elite', weather: 'overcast', opponents: 7, minPR: 334, rewardCredits: 19000, rewardXp: 1500, firstClearBonus: 7000, desc: 'Every 15 seconds the last-placed racer is out. Survive to the end.' },
  { id: 'a4', championshipId: 'alpine', order: 4, name: 'Summit Showdown', trackId: 'alpine', mode: 'race', laps: 4, difficulty: 'elite', weather: 'clear', opponents: 7, minPR: 342, rewardCredits: 24000, rewardXp: 1900, firstClearBonus: 10000, desc: 'Clear skies over the summit. Win to unlock Neo Tokyo.' },

  // Desert Storm
  { id: 'd1', championshipId: 'desert', order: 1, name: 'Mesa Sprint', trackId: 'mesa', mode: 'race', laps: 3, difficulty: 'elite', weather: 'clear', opponents: 7, minPR: 360, rewardCredits: 22000, rewardXp: 1600, firstClearBonus: 7000, desc: 'Long straights and late apexes under a burning desert sun.' },
  { id: 'd2', championshipId: 'desert', order: 2, name: 'Knockout Dunes', trackId: 'mesa', mode: 'knockout', laps: 8, difficulty: 'elite', weather: 'clear', opponents: 7, minPR: 370, rewardCredits: 23000, rewardXp: 1700, firstClearBonus: 7000, desc: 'Survive eight laps of knockout racing across the mesa.' },
  { id: 'd3', championshipId: 'desert', order: 3, name: 'Elimination Heat', trackId: 'mesa', mode: 'elimination', laps: 4, difficulty: 'elite', weather: 'clear', opponents: 7, minPR: 378, rewardCredits: 24000, rewardXp: 1800, firstClearBonus: 8000, desc: 'A sandstorm is closing in — and so is the elimination clock.' },
  { id: 'd4', championshipId: 'desert', order: 4, name: 'Desert Crown', trackId: 'mesa', mode: 'race', laps: 4, difficulty: 'legend', weather: 'clear', opponents: 7, minPR: 388, rewardCredits: 30000, rewardXp: 2400, firstClearBonus: 12000, desc: 'Legend difficulty. Win the desert crown.' },

  // Neo Tokyo Legends
  { id: 't1', championshipId: 'tokyo', order: 1, name: 'Neon Arrival', trackId: 'neo_tokyo', mode: 'race', laps: 3, difficulty: 'elite', weather: 'rain', opponents: 7, minPR: 410, rewardCredits: 28000, rewardXp: 2200, firstClearBonus: 8000, desc: 'Rain-slick neon streets. Respect the walls and trust your tyres.' },
  { id: 't2', championshipId: 'tokyo', order: 2, name: 'Checkpoint Grid', trackId: 'neo_tokyo', mode: 'checkpoint', laps: 2, difficulty: 'legend', weather: 'storm', opponents: 7, minPR: 422, rewardCredits: 30000, rewardXp: 2300, firstClearBonus: 8000, desc: 'A storm rolls through Neo Tokyo. Beat every checkpoint before time runs out.' },
  { id: 't3', championshipId: 'tokyo', order: 3, name: 'Midnight Elimination', trackId: 'neo_tokyo', mode: 'elimination', laps: 4, difficulty: 'legend', weather: 'rain', opponents: 7, minPR: 432, rewardCredits: 32000, rewardXp: 2500, firstClearBonus: 9000, desc: 'Last place is eliminated every 15 seconds under the midnight rain.' },
  { id: 't4', championshipId: 'tokyo', order: 4, name: 'Legend of the City', trackId: 'neo_tokyo', mode: 'race', laps: 5, difficulty: 'legend', weather: 'rain', opponents: 7, minPR: 445, rewardCredits: 50000, rewardXp: 4000, firstClearBonus: 25000, desc: 'The final race. Five laps. Legend difficulty. Become the Legend of Neo Tokyo.' },
];

export const EVENT_BY_ID = Object.fromEntries(CAREER_EVENTS.map((e) => [e.id, e]));

// ---------------------------------------------------------------------------
// ACHIEVEMENTS
// Evaluated server-side from authoritative statistics after each transaction.
// ---------------------------------------------------------------------------
export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'First Blood', desc: 'Win your first race', icon: 'trophy', stat: 'wins', goal: 1, rewardCredits: 2000 },
  { id: 'podium_regular', name: 'Podium Regular', desc: 'Finish on the podium 10 times', icon: 'podium', stat: 'podiums', goal: 10, rewardCredits: 5000 },
  { id: 'centurion', name: 'Season Regular', desc: 'Complete 25 races', icon: 'flag', stat: 'races_completed', goal: 25, rewardCredits: 8000 },
  { id: 'speed_demon', name: 'Speed Demon', desc: 'Hit 300 km/h in a race', icon: 'speed', stat: 'top_speed_kmh', goal: 300, rewardCredits: 4000 },
  { id: 'beyond_speed', name: 'Beyond Speed', desc: 'Hit 380 km/h in a race', icon: 'speed', stat: 'top_speed_kmh', goal: 380, rewardCredits: 8000 },
  { id: 'drift_king', name: 'Drift King', desc: 'Drift a total of 2,000 m', icon: 'drift', stat: 'total_drift_m', goal: 2000, rewardCredits: 6000 },
  { id: 'nitro_addict', name: 'Nitro Addict', desc: 'Use nitro for 5 minutes total', icon: 'nitro', stat: 'total_nitro_s', goal: 300, rewardCredits: 5000 },
  { id: 'collector', name: 'Collector', desc: 'Own 5 vehicles', icon: 'car', stat: 'cars_owned', goal: 5, rewardCredits: 10000 },
  { id: 'master_tuner', name: 'Master Tuner', desc: 'Install 20 performance upgrades', icon: 'wrench', stat: 'upgrades_installed', goal: 20, rewardCredits: 8000 },
  { id: 'champion', name: 'Champion', desc: 'Win a career event', icon: 'crown', stat: 'career_wins', goal: 1, rewardCredits: 5000 },
  { id: 'road_warrior', name: 'Road Warrior', desc: 'Win 10 races', icon: 'trophy', stat: 'wins', goal: 10, rewardCredits: 12000 },
  { id: 'globetrotter', name: 'Globetrotter', desc: 'Race on all 6 circuits', icon: 'globe', stat: 'tracks_raced', goal: 6, rewardCredits: 10000 },
  { id: 'high_roller', name: 'High Roller', desc: 'Earn 500,000 credits in race rewards', icon: 'coins', stat: 'credits_earned', goal: 500000, rewardCredits: 15000 },
  { id: 'untouchable', name: 'Untouchable', desc: 'Win a race on Legend difficulty', icon: 'skull', stat: 'legend_wins', goal: 1, rewardCredits: 20000 },
  { id: 'career_legend', name: 'Career Legend', desc: 'Win all 20 career events', icon: 'crown', stat: 'career_wins', goal: 20, rewardCredits: 50000 },
];

export const RACE_MODES = {
  race: { id: 'race', name: 'Circuit Race', icon: 'flag', desc: 'First across the line after the set number of laps wins.', ai: true, laps: true, defaultLaps: 3, minLaps: 1, maxLaps: 5 },
  time_trial: { id: 'time_trial', name: 'Time Trial', icon: 'stopwatch', desc: 'Alone against the clock. Chase the perfect lap.', ai: false, laps: true, defaultLaps: 3, minLaps: 1, maxLaps: 5 },
  elimination: { id: 'elimination', name: 'Elimination', icon: 'skull', desc: 'Every 16 seconds the last-placed racer is eliminated. Be the last one standing.', ai: true, laps: true, defaultLaps: 4, minLaps: 2, maxLaps: 6 },
  knockout: { id: 'knockout', name: 'Knockout', icon: 'knockout', desc: 'At the end of every lap, the last-placed racer is knocked out.', ai: true, laps: true, defaultLaps: 8, minLaps: 4, maxLaps: 8, lockLaps: true },
  checkpoint: { id: 'checkpoint', name: 'Checkpoint Rush', icon: 'checkpoint', desc: 'Reach every checkpoint before the timer runs out. Each gate adds time.', ai: true, laps: true, defaultLaps: 2, minLaps: 1, maxLaps: 3 },
  free_drive: { id: 'free_drive', name: 'Free Drive', icon: 'road', desc: 'No rivals, no timers. Just you, the car and the open road.', ai: false, laps: false, defaultLaps: 0, minLaps: 0, maxLaps: 0 },
};

// ---------------------------------------------------------------------------
// TRACK MATH (pure JS, shared client/server)
// ---------------------------------------------------------------------------
export function trackLengthApprox(points, samplesPerSegment = 24) {
  const n = points.length;
  let len = 0;
  let prev = null;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 1; s <= samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      // centripetal Catmull-Rom (alpha = 0.5)
      const t0 = 0;
      const t1 = t0 + Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), 0.5) || 0.0001;
      const t2 = t1 + Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]), 0.5) || 0.0001;
      const t3 = t2 + Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1], p3[2] - p2[2]), 0.5) || 0.0001;
      const tt = t1 + (t2 - t1) * t;
      const A1 = lerp3(p0, p1, (tt - t0) / (t1 - t0));
      const A2 = lerp3(p1, p2, (tt - t1) / (t2 - t1));
      const A3 = lerp3(p2, p3, (tt - t2) / (t3 - t2));
      const B1 = lerp3(A1, A2, (tt - t0) / (t2 - t0));
      const B2 = lerp3(A2, A3, (tt - t1) / (t3 - t1));
      const C = lerp3(B1, B2, (tt - t1) / (t2 - t1));
      if (prev) len += Math.hypot(C[0] - prev[0], C[1] - prev[1], C[2] - prev[2]);
      prev = C;
    }
  }
  return len;
}
function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

export const TRACK_LENGTHS = Object.fromEntries(TRACKS.map((t) => [t.id, Math.round(trackLengthApprox(t.points))]));
