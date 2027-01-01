// Agent 2: shows what the physics already does. main.js draws every car flat on the road, so this
// adds jump height, pitch and roll to the car models and lifts the camera with the player.
import { VehicleVisual } from '../engine/VehicleVisual.js';
import { CameraController } from '../engine/CameraController.js';

const CENTRE = 0.65; // metres above the road; cars rotate about this height

const race = () => window.__game?.race;
const roadY = (current, r) => current.geom.pointAtS(r.s).y;

const updateCar = VehicleVisual.prototype.update;
VehicleVisual.prototype.update = function update(dt, s) {
  updateCar.call(this, dt, s);
  const current = race();
  const r = current?.sim.racers.find((x) => current.cars.get(x.id) === this);
  if (!r || !this.group) return;
  const car = r.car;
  // On the ground the model already leans and dives by itself, so add only the slope and ramp tilt.
  const body = car.airborne ? null : car.body;
  const pitch = (car.pitch || 0) - (body?.pitch || 0);
  const roll = (car.roll || 0) - (body?.roll || 0);
  this.group.rotation.order = 'YXZ';
  this.group.rotation.x = -pitch;
  this.group.rotation.z = -roll;
  this.group.position.y = roadY(current, r) + 0.02 + (car.y || 0) + CENTRE * (1 - Math.cos(pitch) * Math.cos(roll));
};

const updateCamera = CameraController.prototype.update;
CameraController.prototype.update = function update(dt, s, opts) {
  const current = race();
  const car = current?.sim.player.car;
  const state = car ? { ...s, y: roadY(current, current.sim.player) + (car.y || 0) * 0.7 } : s;
  return updateCamera.call(this, dt, state, opts);
};
