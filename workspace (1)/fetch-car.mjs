// Downloads the "Car Concept" model (CC BY 4.0, Khronos glTF Sample Assets) and makes a light copy for opponents.
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const url = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CarConcept/glTF-Binary/CarConcept.glb';
fs.mkdirSync('public/models', { recursive: true });
const res = await fetch(url);
if (!res.ok) throw new Error(`car model download failed: ${res.status}`);
fs.writeFileSync('public/models/source.glb', Buffer.from(await res.arrayBuffer()));
const cli = 'npx --yes @gltf-transform/cli@4.5.1';
const opts = '--compress false --texture-compress false --join false --flatten false --instance false --palette false --prune-attributes false';
execSync(`${cli} optimize public/models/source.glb public/models/car.glb ${opts} --texture-size 1024 --simplify-error 0.0005`, { stdio: 'inherit' });
execSync(`${cli} optimize public/models/source.glb public/models/car-lod.glb ${opts} --texture-size 256 --simplify-ratio 0.1 --simplify-error 0.01`, { stdio: 'inherit' });
fs.rmSync('public/models/source.glb');
